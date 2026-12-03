(() => {
  const canvas = document.querySelector(".org-landscape");
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return;

  const timeControl = document.querySelector(".org-time-control");
  const timeToggle = document.querySelector("#org-time-toggle");
  const timePanel = document.querySelector("#org-time-panel");
  const timeSlider = document.querySelector("#org-preview-time");
  const timeValue = document.querySelector("#org-time-value");
  const timeLock = document.querySelector("#org-time-lock");
  const timeReset = document.querySelector("#org-time-reset");
  const timeStatus = document.querySelector("#org-time-status");
  const useStore = window.communityStorage.run;
  const timeKey = "organization-locked-minute";
  const landscape = document.createElement("canvas");
  const ground = landscape.getContext("2d", { alpha: false });
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const sea = window.particleOcean;
  // Local clock, zenith, sky, horizon, meadow, ridges, edge light, sun, starlight.
  const lightingKeys = [
    [0,    "040d0d 081817 142e2a 0d2122 142b29 4f8879 ffe6aa", 1],
    [4.2,  "080f21 17263a 394b59 111f26 213741 789b9c ffd7a4", .83],
    [5.25, "15182d 3b354d a96567 202a34 3b4251 f1a085 ffe1b7", .3],
    [6,    "202d44 71505c eba478 2b3836 4c5255 ffbc80 fff0c4", 0],
    [7.5,  "345974 759ca8 ecc589 3b4c36 557362 f2ca83 fff0c6", 0],
    [10.5, "315a78 5f8f9f b4cbb0 40563f 5b7a6c dddba9 fff1c1", 0],
    [15.4, "324a62 62888c c3c699 394e3f 526d64 edce8f ffedbd", 0],
    [17,   "292842 7f5d65 e0a474 312f2b 595357 ef9d61 ffe4a5", 0],
    [18,   "211b32 673247 d56d49 231f29 42333b ff874c ffe5a1", 0],
    [18.7, "141927 37263c 94514f 1d2229 332b3b f68765 ffbe86", .18],
    [20.2, "071111 112521 263a34 0f2424 19322e 6b9a82 ffc394", .85],
    [24,   "040d0d 081817 142e2a 0d2122 142b29 4f8879 ffe6aa", 1]
  ].map(([hour, palette, starlight]) => ({
    hour,
    tones: palette.split(" ").map(hex => [0, 2, 4].map(index => parseInt(hex.slice(index, index + 2), 16))),
    starlight
  }));
  const grassShades = [.065, .12, .19, .27, .37, .5];
  let terrain;
  let lighting;
  let lightingTick;
  let previewMinute;
  let lockedMinute;
  let savingTime = false;
  let stars = [];
  let grass = [];
  let frame;
  let clockTimer;
  let lastPaint = -Infinity;

  const limit = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
  const mix = (a, b, amount) => a.map((channel, index) => channel + (b[index] - channel) * amount);
  const color = (rgb, alpha = 1) => `rgba(${rgb.map(Math.round).join(",")},${alpha})`;

  function lightingAt(hour) {
    const next = lightingKeys.findIndex(key => key.hour > hour);
    const a = lightingKeys[next - 1];
    const b = lightingKeys[next];
    const position = (hour - a.hour) / (b.hour - a.hour);
    const eased = position * position * (3 - 2 * position);
    const [zenith, sky, horizon, meadow, ridge, light, sun] = a.tones.map((tone, i) => mix(tone, b.tones[i], eased));
    const arc = (hour - 6) / 12;
    const starlight = a.starlight + (b.starlight - a.starlight) * eased;
    const twilight = Math.max(Math.exp(-(((hour - 6) / 1.45) ** 2)), Math.exp(-(((hour - 18) / 1.4) ** 2)));
    return {
      zenith, sky, horizon, meadow, ridge, light, sun, starlight, twilight,
      sunX: .18 + .64 * limit(arc),
      sunY: .416 - .29 * Math.sin(Math.PI * arc),
      sunStrength: limit((hour - 4.9) / .63) * limit((19.15 - hour) / .62),
      grass: grassShades.map(shade => color(mix(meadow, light, shade * (1 - twilight * .17))))
    };
  }

  function buildLandscape() {
    const { width, height } = landscape;
    let seed = 4819;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Offset the distant ridges so the darker valley opens behind the island rail.
    const ridges = [[.515, .071, .052], [.552, .063, .073], [.59, .041, .034]].map(([base, left, right]) => {
      const silhouette = new Path2D();
      const ridgeLine = [];
      for (let i = 0; i <= 180; i++) {
        const x = i / 180;
        const leftHill = left * Math.exp(-((x - .19) ** 2) / .026);
        const rightHill = right * Math.exp(-((x - .83) ** 2) / .018);
        const rise = .009 * Math.sin(x * 28 + base * 18) + .003 * Math.sin(x * 128) + .005 * random();
        const px = Math.round(x * width);
        const py = Math.round((base - leftHill - rightHill - rise) * height);
        silhouette.lineTo(px, py);
        ridgeLine.push([px, py]);
      }
      silhouette.lineTo(width, height * .72);
      silhouette.lineTo(0, height * .72);
      silhouette.closePath();
      return { silhouette, ridgeLine };
    });

    const field = [];
    for (let i = 0; i < width * .85; i++) {
      const depth = random() ** 2;
      const x = Math.round(random() * width);
      const y = Math.round((.53 + .46 * depth) * height);
      const length = Math.round((5 + random() ** 2 * 69) * (.22 + depth * .9));
      field.push({ x, y, length, thickness: depth < .1 ? 1 : 2, lit: random() > .58 });
    }

    const grain = document.createElement("canvas");
    grain.width = grain.height = 120;
    const texture = grain.getContext("2d");
    for (let y = 0; y < grain.height; y++) {
      for (let x = y % 2; x < grain.width; x += 2) {
        const shade = random();
        if (shade < .24) continue;
        texture.fillStyle = shade < .58 ? "#01060526" : "#ede4bc10";
        texture.fillRect(x, y, 1, 1);
      }
    }
    terrain = { ridges, field, grain: ground.createPattern(grain, "repeat") };

    // Project the actual foreground particles into the sky and keep their flash identities.
    stars = (sea?.foregroundStars() ?? []).map(point => {
      const drift = (point.response - .5) * .019 + ((point.flashRate - .39) / .56 - .5) * .019;
      return {
        ...point,
        x: Math.round(point.x * width),
        y: Math.round((.043 + 1.27 * (1 - point.y) + drift) * height),
        size: point.size * width / canvas.clientWidth
      };
    });

    grass = grassShades.map(() => []);
    for (let i = 0; i < Math.max(230, width * .87); i++) {
      const x = random();
      const depth = random() ** 1.35;
      const y = (.526 + .49 * depth) * height;
      const meadow = .56 + .44 * Math.sin(x * 22 - depth * 8) ** 2;
      const scale = (.09 + depth ** 1.45 * .94) * meadow;
      const blades = 2 + Math.floor(random() * 2);
      const color = Math.floor(random() ** 1.8 * grass.length);
      for (let blade = 0; blade < blades; blade++) {
        const bladeHeight = scale * (5 + random() * Math.min(37, height * .083));
        grass[color].push({
          x: x * width + (random() - .5) * scale * 13,
          y: y + random() * scale * 4,
          height: bladeHeight,
          width: Math.max(.54, scale * (.8 + random() * 1.3)),
          sway: .15 + random() * .75,
          phase: x * -17 + depth * 6 + random() * .56
        });
      }
    }
  }

  function paintSky(width, height) {
    const { zenith, sky, horizon, sun, light, sunX, sunY, twilight, starlight, sunStrength } = lighting;
    const backdrop = ground.createLinearGradient(0, 0, 0, height * .56);
    backdrop.addColorStop(0, color(zenith));
    backdrop.addColorStop(.49, color(sky));
    backdrop.addColorStop(.87, color(horizon));
    backdrop.addColorStop(1, color(mix(horizon, lighting.ridge, .35)));
    ground.fillStyle = backdrop;
    ground.fillRect(0, 0, width, Math.ceil(height * .575));

    const falloff = ground.createLinearGradient(0, 0, width, 0);
    const coolAir = mix(zenith, sky, .55);
    falloff.addColorStop(0, color(coolAir, twilight * (sunX * .58 + .02)));
    falloff.addColorStop(sunX, color(coolAir, 0));
    falloff.addColorStop(1, color(coolAir, twilight * ((1 - sunX) * .58 + .02)));
    ground.fillStyle = falloff;
    ground.fillRect(0, 0, width, height * .555);

    const centerX = sunX * width;
    const centerY = sunY * height;
    const radius = Math.max(3, Math.round(Math.min(width * .034, height * .053) * (.76 + .24 * twilight)));
    if (sunStrength > 0) {
      ground.save();
      ground.globalAlpha = sunStrength;
      ground.scale(1.55, 1);
      const glowRadius = height * (.16 + twilight * .17);
      const glow = ground.createRadialGradient(centerX / 1.55, centerY, radius * .25, centerX / 1.55, centerY, glowRadius);
      glow.addColorStop(0, color(sun, .62 + twilight * .17));
      glow.addColorStop(.3, color(light, .24 + twilight * .15));
      glow.addColorStop(1, color(light, 0));
      ground.fillStyle = glow;
      ground.fillRect(0, 0, width / 1.55, height * .555);
      ground.restore();

      // Horizontal integer scan lines keep the sun's outline pixel-sharp.
      const disk = ground.createLinearGradient(0, centerY - radius, 0, centerY + radius);
      disk.addColorStop(0, color(mix(sun, [255, 252, 226], .68)));
      disk.addColorStop(.58, color(sun));
      disk.addColorStop(1, color(mix(sun, light, .68 * twilight)));
      ground.fillStyle = disk;
      ground.globalAlpha = sunStrength;
      for (let row = -radius; row <= radius; row++) {
        const span = Math.sqrt(radius ** 2 - row ** 2);
        ground.fillRect(Math.round(centerX - span), Math.round(centerY) + row, Math.round(span * 2) + 1, 1);
      }
      ground.globalAlpha = 1;
    }

    // Broken, tapered cloud bands catch warm light on their lower edges.
    const clouds = [
      [.025, .28, .24, .75], [.31, .21, .19, .65], [.69, .275, .26, 1], [.81, .16, .21, .62],
      [.035, .38, .27, 1], [.26, .337, .24, .66], [.55, .35, .24, .71], [.76, .38, .22, .83],
      [.083, .415, .28, .64], [.37, .445, .22, .57], [.685, .431, .25, .64], [.865, .47, .14, .68]
    ];
    const cloudStrength = 1 - .86 * starlight;
    for (const [x, y, span, opacity] of clouds) {
      const nearSun = Math.exp(-(((x + span * .5 - sunX) / .33) ** 2));
      const rows = Math.max(2, Math.round(height * .013 * opacity));
      for (let row = 0; row < rows; row++) {
        const slope = Math.sin((row + 1) / (rows + 1) * Math.PI);
        for (let piece = 0; piece < 7; piece++) {
          const rough = Math.sin(x * 490 + row * 2.91 + piece * 4.17);
          const taper = .2 + .8 * Math.sin((piece + 1) / 8 * Math.PI);
          const length = span * width / 7 * slope * taper * (1.12 + rough * .25);
          const left = Math.round((x + span / 7 * (piece + (rough - .2) * .19)) * width);
          const top = Math.round(y * height + row + rough * 1.25);
          const edge = row >= rows * .66;
          ground.fillStyle = edge
            ? color(light, opacity * cloudStrength * (.15 + twilight * nearSun * .34))
            : color(mix(zenith, horizon, .18), opacity * cloudStrength * (.16 + twilight * .17));
          ground.fillRect(left, top, Math.max(1, Math.round(length)), 1);
        }
      }
    }
  }

  function paintLandscape() {
    const { width, height } = landscape;
    const { meadow, horizon, ridge, light, twilight, starlight, sunX } = lighting;
    const fieldBase = ground.createLinearGradient(0, height * .49, 0, height);
    fieldBase.addColorStop(0, color(mix(meadow, horizon, .34)));
    fieldBase.addColorStop(.29, color(meadow));
    fieldBase.addColorStop(1, color(mix(meadow, [5, 20, 16], .21)));
    ground.fillStyle = fieldBase;
    ground.fillRect(0, 0, width, height);
    paintSky(width, height);

    for (const [index, { silhouette, ridgeLine }] of terrain.ridges.entries()) {
      const slope = ground.createLinearGradient(0, height * .43, 0, height * .72);
      slope.addColorStop(0, color(mix(ridge, horizon, .13 - index * .055)));
      slope.addColorStop(.57, color(mix(ridge, meadow, .30 + index * .24)));
      slope.addColorStop(1, color(meadow, 0));
      ground.fillStyle = slope;
      ground.fill(silhouette);
      for (let sample = index; sample < ridgeLine.length - 1; sample += 2) {
        const [x, y] = ridgeLine[sample];
        const falloff = Math.exp(-(((x / width - sunX) / .26) ** 2));
        const strength = (1 - starlight * .75) * (.08 + .31 * twilight * falloff);
        ground.fillStyle = color(light, strength);
        ground.fillRect(x, y + 1, Math.max(1, ridgeLine[sample + 1][0] - x), 1);
      }
    }

    ground.fillStyle = color(mix(meadow, [2, 13, 12], .8), .34);
    for (const { x, y, length, thickness, lit } of terrain.field) {
      if (!lit) ground.fillRect(x, y, length, thickness);
    }
    for (const { x, y, length, thickness, lit } of terrain.field) {
      if (!lit) continue;
      const falloff = Math.exp(-(((x / width - sunX) / .31) ** 2));
      ground.fillStyle = color(light, .06 + .09 * twilight * falloff);
      ground.fillRect(x, y, length, thickness);
    }

    ground.fillStyle = terrain.grain;
    ground.globalAlpha = .52 + .28 * starlight;
    ground.fillRect(0, 0, width, height);
    ground.globalAlpha = 1;
  }

  function refreshLighting() {
    const now = new Date();
    const chosenMinute = previewMinute ?? lockedMinute;
    const minute = chosenMinute ?? now.getHours() * 60 + now.getMinutes();
    const seconds = chosenMinute === undefined ? now.getSeconds() : 0;
    const locked = chosenMinute !== undefined && chosenMinute === lockedMinute;
    const formatted = [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, "0")).join(":");
    timeSlider.value = minute;
    timeSlider.setAttribute("aria-valuetext", formatted);
    timeValue.textContent = formatted;
    timeToggle.setAttribute("aria-label", `组织时间 ${formatted}${locked ? "，已锁定" : ""}`);
    timeControl.toggleAttribute("data-locked", locked);
    timeSlider.disabled = savingTime;
    timeLock.disabled = savingTime || locked;
    timeLock.textContent = locked ? "已锁定" : "锁定此时间";
    timeReset.disabled = savingTime || chosenMinute === undefined;

    const tick = minute * 4 + Math.floor(seconds / 15);
    if (tick === lightingTick || !terrain) return;
    lightingTick = tick;
    lighting = lightingAt(minute / 60 + seconds / 3600);
    paintLandscape();
    if (reducedMotion.matches) paint(0);
  }

  function setTimePanel(open, returnFocus = false) {
    if (!open && (returnFocus || timePanel.contains(document.activeElement))) {
      timeToggle.focus({ preventScroll: true });
    }
    timeControl.toggleAttribute("data-open", open);
    timeToggle.setAttribute("aria-expanded", String(open));
    timePanel.inert = !open;
    if (!open && previewMinute !== undefined) {
      previewMinute = undefined;
      refreshLighting();
    }
  }

  const restoredTime = useStore("settings", "readonly", store => store.get(timeKey))
    .then(minute => {
      if (!Number.isInteger(minute) || minute < 0 || minute > 1439) return;
      lockedMinute = minute;
      refreshLighting();
    })
    .catch(() => {});

  async function saveLockedTime(minute) {
    if (savingTime) return;
    const focusInPanel = timePanel.contains(document.activeElement);
    savingTime = true;
    timeStatus.textContent = "";
    refreshLighting();
    try {
      await restoredTime;
      await useStore("settings", "readwrite", store => minute === undefined
        ? store.delete(timeKey)
        : store.put(minute, timeKey));
      lockedMinute = minute;
      previewMinute = undefined;
      if (minute !== undefined && timeControl.hasAttribute("data-open")) setTimePanel(false, true);
    } catch {
      timeStatus.textContent = "时间设置保存失败，请重试。";
    } finally {
      savingTime = false;
      refreshLighting();
      if (focusInPanel && timeControl.hasAttribute("data-open")) timeSlider.focus({ preventScroll: true });
    }
  }

  function paint(time) {
    ctx.drawImage(landscape, 0, 0);
    ctx.fillStyle = "#e9ddca";
    if (lighting.starlight > .005) {
      for (const star of stars) {
        const flash = sea.foregroundFlash(star);
        ctx.globalAlpha = lighting.starlight * (.04 + star.foregroundLight * .087 + star.star * .39 + flash * .82);
        ctx.fillRect(star.x, star.y, star.size, star.size * .79 + flash * .28);
      }
    }
    ctx.globalAlpha = 1;

    for (const [index, blades] of grass.entries()) {
      ctx.fillStyle = lighting.grass[index];
      ctx.beginPath();
      for (const { x, y, height, width, sway, phase } of blades) {
        const wind = .45 + .39 * Math.sin(time * 1.85 + phase) + .16 * Math.sin(time * 3.1 + phase * .7);
        const bend = height * (sway * .64 - .16 + wind * .8);
        ctx.moveTo(x - width / 2, y);
        ctx.quadraticCurveTo(x + bend * .13, y - height * .71, x + bend, y - height);
        ctx.quadraticCurveTo(x + bend * .34 + width, y - height * .54, x + width / 2, y);
        ctx.closePath();
      }
      ctx.fill();
    }
  }

  function animate(now) {
    if (now - lastPaint >= 30) {
      paint(now / 1000);
      lastPaint = now;
    }
    frame = requestAnimationFrame(animate);
  }

  function update() {
    cancelAnimationFrame(frame);
    clearInterval(clockTimer);
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth && timeControl.hasAttribute("data-open")) setTimePanel(false);
    if (!clientWidth || !clientHeight || document.hidden) return;

    const scale = clientWidth < 640 ? 1.65 : 1.9;
    const width = Math.round(clientWidth / scale);
    const height = Math.round(clientHeight / scale);
    if (width !== landscape.width || height !== landscape.height || !grass.length) {
      canvas.width = landscape.width = width;
      canvas.height = landscape.height = height;
      buildLandscape();
      lightingTick = undefined;
    }
    refreshLighting();
    clockTimer = setInterval(refreshLighting, 15000);
    lastPaint = -Infinity;
    paint(0);
    if (!reducedMotion.matches) frame = requestAnimationFrame(animate);
  }

  timeToggle.addEventListener("click", () => setTimePanel(!timeControl.hasAttribute("data-open")));
  timeSlider.addEventListener("input", () => {
    previewMinute = timeSlider.valueAsNumber;
    refreshLighting();
  });
  timeLock.addEventListener("click", () => saveLockedTime(timeSlider.valueAsNumber));
  timeReset.addEventListener("click", () => saveLockedTime(undefined));
  timeControl.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !timeControl.hasAttribute("data-open")) return;
    event.stopPropagation();
    setTimePanel(false, true);
  });
  document.addEventListener("pointerdown", event => {
    if (timeControl.hasAttribute("data-open") && !timeControl.contains(event.target)) setTimePanel(false);
  });
  new ResizeObserver(update).observe(canvas);
  reducedMotion.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
})();
