(() => {
  const canvas = document.getElementById("particle-ocean");
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return;

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const horizonRatio = .56;
  const skyPadding = 60;
  const pointerRadius = 10;
  const sky = document.createElement("canvas");
  const skyCtx = sky.getContext("2d", { alpha: false });
  const fog = document.createElement("canvas");
  const fogCtx = fog.getContext("2d");
  const pointer = { x: 0, y: 0, fromX: 0, fromY: 0, inside: false };

  let width, height, horizon;
  let points = [];
  let dust = [];
  let haloColumns = [];
  let motes = [];
  let stars = [];
  let dustMoving = false;
  let time = 0;
  let frameId;
  let lastFrame;

  function gaussian(value) {
    return Math.exp(-value * value);
  }

  function random(x, y, seed = 0) {
    let bits = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2246822519);
    bits = Math.imul(bits ^ (bits >>> 13), 1274126177);
    return ((bits ^ (bits >>> 16)) >>> 0) / 4294967296;
  }

  function haloCrest(u) {
    const arc = Math.sqrt(Math.max(0, 1 - (u / .487) ** 2));
    return arc * (.216 + .013 * Math.sin(u * 15 + .4) + .007 * Math.sin(u * 37 + 1.5));
  }

  function haloLight(u, rise) {
    const crest = haloCrest(u);
    const waterline = .0041 * Math.sin(u * 17 + .32) + .0022 * Math.sin(u * 43 + .75);
    const relativeRise = rise - waterline;
    const waterDepth = Math.max(0, -relativeRise);
    const radius = Math.hypot(u / .271, Math.max(0, relativeRise) / .105);
    const dome = 181 * gaussian(radius);
    const shoulder = 21 * gaussian(u / .49) * gaussian((relativeRise - crest * .41) / .070);
    const rim = 60 * gaussian((relativeRise - .004) / .017) * gaussian(u / .228);
    const spill = 25 * gaussian((relativeRise + .018) / .027) * gaussian(u / .282);
    const fadeWidth = .023 + .018 * gaussian(u / .31) + .004 * Math.sin(u * 19 + .7);
    const fade = gaussian(waterDepth / fadeWidth);
    const ripples = 1 + .093 * Math.min(1, waterDepth / .022) * Math.sin(u * 43 + waterDepth * 490);
    const breakup = 1 + .044 * Math.sin(u * 27 - rise * 78) * Math.cos(u * 43 + rise * 52);
    // 较暗的水汽承接外侧的光，亮处向海面过渡时不会形成一条硬线。
    const bank = 11 * gaussian((relativeRise + .026) / .035) * gaussian(u / .53);
    return (dome + shoulder + rim + spill) * fade * ripples * breakup + bank;
  }

  function buildSky() {
    sky.width = width + skyPadding * 2;
    sky.height = Math.ceil(height * .65) + skyPadding;
    fog.width = Math.ceil(sky.width / 3.2);
    fog.height = Math.ceil(sky.height / 3.2);
    dust = [];
    motes = [];
    dustMoving = false;

    const pixels = fogCtx.createImageData(fog.width, fog.height);
    for (let y = 0; y < fog.height; y++) {
      const rise = (horizon + skyPadding - (y + .5) * sky.height / fog.height) / height;
      for (let x = 0; x < fog.width; x++) {
        const u = ((x + .5) * sky.width / fog.width - sky.width / 2) / width;
        // 先在低分辨率画布上合成光带，让小颗粒附在连续的明暗上。
        const tone = haloLight(u, rise) * .727;
        const grain = (random(x, y, 73) - .5) * 14 * Math.min(1, tone / 55);
        const light = Math.max(0, Math.round((tone + grain) / 5) * 5);
        const i = (y * fog.width + x) * 4;
        pixels.data[i] = 13 + light;
        pixels.data[i + 1] = 13 + light * .965;
        pixels.data[i + 2] = 13 + light * .899;
        pixels.data[i + 3] = 255;
      }
    }
    fogCtx.putImageData(pixels, 0, 0);
    skyCtx.drawImage(fog, 0, 0, sky.width, sky.height);

    const step = 3.4;
    const bottom = horizon + skyPadding + height * .101;
    const top = horizon + skyPadding - height * .34;
    for (let y = Math.max(0, top); y < bottom; y += step) {
      const row = Math.round(y / step);
      for (let x = row % 2 * step / 2; x < sky.width; x += step) {
        const col = Math.round(x / step);
        const u = (x - sky.width / 2) / width;
        const rise = (horizon + skyPadding - y) / height;
        const light = haloLight(u, rise);
        const grain = random(col, row, 7);
        if (light < 2.8 || grain < .13) continue;

        const density = Math.min(1, light / 142);
        const size = 1 + Math.round(density * .76 + grain * .57);
        const thickness = size * (1 - .48 * Math.min(1, Math.max(0, -rise) / .043));
        const baseX = Math.round(x + (random(col, row, 5) - .5) * .75);
        const baseY = Math.round(y);
        const color = grain > .56 ? "#e8ddc9" : "#151310";
        const alpha = density * (grain > .56 ? .099 + .132 * grain : .252 + .181 * (1 - grain));
        const dot = {
          x: baseX - skyPadding, y: baseY - skyPadding,
          size, thickness, color, alpha, response: grain, dx: 0, dy: 0
        };
        const drift = random(col, row, 23);
        if (grain > .64 && light > 22 && drift < .12) {
          motes.push({ ...dot, phase: random(col, row, 24) * Math.PI * 2, speed: 1.15 + drift * 17 });
          continue;
        }

        dust.push(dot);
        skyCtx.fillStyle = color;
        skyCtx.globalAlpha = alpha;
        skyCtx.fillRect(baseX, baseY, size, thickness);
      }
    }
    skyCtx.globalAlpha = 1;
  }

  function buildOuterHalo() {
    haloColumns = [];
    const step = 4.2;
    for (let col = 0, x = step / 2; x < width; col++, x += step) {
      const u = x / width - .5;
      const crest = haloCrest(u);
      if (crest < .045) continue;
      const band = [];
      const top = Math.ceil((horizon - height * (crest + .065)) / step) * step;
      const bottom = horizon - height * (crest * .62);
      for (let y = Math.max(0, top); y < bottom; y += step) {
        const row = Math.round(y / step);
        const grain = random(col, row, 51);
        if (grain < .29) continue;
        band.push({
          x: Math.round(x + (row % 2 ? 1.3 : 0)), y: Math.round(y),
          rise: (horizon - y) / height,
          size: grain > .74 ? 2 : 1,
          alpha: .53 + grain * .47,
          response: grain, dx: 0, dy: 0
        });
      }
      haloColumns.push({ u, crest, alpha: gaussian(u / .47) * Math.min(1, crest / .109), band });
    }
  }

  function buildStars() {
    const count = Math.min(250, Math.round(width * horizon / 4100));
    stars = [];
    for (let i = 0; i < count; i++) {
      const response = random(i, 0, 39);
      stars.push({
        x: width * (.02 + .96 * random(i, 0, 37)),
        y: horizon * (.055 + .84 * random(i, 0, 38)),
        size: .54 + 1.21 * response ** 2,
        alpha: .10 + .47 * response ** 1.7,
        phase: random(i, 0, 40) * Math.PI * 2,
        response, dx: 0, dy: 0
      });
    }
  }

  function makeGrain() {
    const grain = document.createElement("canvas");
    grain.width = grain.height = 192;
    const grainCtx = grain.getContext("2d");
    const pixels = grainCtx.createImageData(grain.width, grain.height);
    for (let y = 0; y < grain.height; y++) {
      for (let x = 0; x < grain.width; x++) {
        const sample = random(x, y, 3) - .5;
        const i = (y * grain.width + x) * 4;
        const tone = sample > 0 ? 230 : 0;
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = tone;
        pixels.data[i + 3] = Math.abs(sample) * 18;
      }
    }
    grainCtx.putImageData(pixels, 0, 0);
    return ctx.createPattern(grain, "repeat");
  }

  const grain = makeGrain();
  const reflectionLight = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  reflectionLight.addColorStop(0, "#c7b2974b");
  reflectionLight.addColorStop(.35, "#a9977d2a");
  reflectionLight.addColorStop(.72, "#776c5d0e");
  reflectionLight.addColorStop(1, "#776c5d00");

  const surfaceLight = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  surfaceLight.addColorStop(0, "#e4d6be85");
  surfaceLight.addColorStop(.39, "#c9b69a54");
  surfaceLight.addColorStop(.76, "#aa99821b");
  surfaceLight.addColorStop(1, "#aa998200");
  const surfaceBands = [
    { depth: .019, width: .265, thickness: .0060, opacity: .59 },
    { depth: .037, width: .191, thickness: .0049, opacity: .62 },
    { depth: .055, width: .113, thickness: .0037, opacity: .50 },
    { depth: .068, width: .064, thickness: .0025, opacity: .42 }
  ];

  function buildSea() {
    points = [];
    const span = height - horizon;
    const spacing = Math.max(.8, Math.min(1.55, width / 1440));
    // 沿透视方向成列布点，远端收紧，近处逐行展开。
    for (let row = 0, y = 0; y < span + 26; row++) {
      const depth = y / span;
      const stepX = (5.15 + 32 * depth) * spacing;
      const columns = Math.ceil((width / 2 + 40) / stepX);
      const rowOffset = row % 2 * .07 + (random(0, row, 17) - .5) * .08;
      const distant = Math.min(1, .43 + depth * 8.7);
      const fade = Math.exp(-4.65 * depth ** 1.55);
      const flatten = .47 + .53 * Math.min(1, depth / .085);
      const foreground = Math.max(0, Math.min(1, (depth - .30) / .18));
      const foregroundLight = foreground * gaussian((depth - .55) / .28);

      for (let col = -columns; col <= columns; col++) {
        const variation = random(col, row, 1);
        const x = (col + rowOffset + (variation - .5) * .17) * stepX;
        const u = x / width;
        const drift = random(col, row, 12);
        const side = Math.abs(u);
        const crestDepth = .117 + .066 * gaussian((side - .33) / .13);
        const offshore = gaussian((depth - crestDepth) / .139);
        const shoulders = 1 - gaussian(u / .231);
        points.push({
          x,
          y: y + (drift - .5) * (.9 + 4.1 * depth),
          depth, flatten,
          phase: u * 18 + 16 * depth + 1.8 * Math.sin(u * 12),
          ripple: 42 * depth - 22 * u + Math.sin(u * 25) * 1.4,
          light: distant * fade * (.13 + .64 * variation) * (.37 + 1.74 * offshore * shoulders),
          reflect: gaussian((depth - .039) / .112),
          reflectionWidth: width * (.136 - .050 * Math.min(1, depth)),
          size: .70 + 1.12 * variation + .47 * depth,
          amplitude: 1.8 + depth * 12.5,
          flicker: drift * 18,
          star: drift > .942 ? .28 * gaussian((depth - .37) / .42) : 0,
          foregroundLight: foregroundLight * (.49 + .51 * variation),
          flashSeed: Math.imul(row, 374761393) + col,
          flashPhase: variation * 2.7,
          flashRate: .39 + drift * .56,
          response: variation, dx: 0, dy: 0
        });
      }

      y += (2.0 + 22 * depth ** 1.28) * spacing * (1 - .27 * foreground);
    }
  }

  function displace(point, x, y, stroke, decay) {
    point.dx = Math.abs(point.dx) < .025 ? 0 : point.dx * decay;
    point.dy = Math.abs(point.dy) < .025 ? 0 : point.dy * decay;
    if (!stroke || x < stroke.left || x > stroke.right || y < stroke.top || y > stroke.bottom) return;

    // 粒子响应鼠标走过的线段，快速划过也能带动沿途的颗粒。
    const rx = x - stroke.x;
    const ry = y - stroke.y;
    const along = Math.max(0, Math.min(stroke.length, rx * stroke.ux + ry * stroke.uy));
    const sideX = rx - along * stroke.ux;
    const sideY = ry - along * stroke.uy;
    const distance = (sideX * sideX + sideY * sideY) / (pointerRadius * pointerRadius);
    if (distance >= 1) return;

    const push = (1 - distance) ** 2 * stroke.strength * (.32 + .68 * point.response);
    const sideways = (point.response - .5) * .74;
    const targetX = (stroke.ux - stroke.uy * sideways + sideX / pointerRadius * 1.5) * push;
    const targetY = (stroke.uy + stroke.ux * sideways + sideY / pointerRadius * 1.5) * push;
    point.dx += (targetX - point.dx) * .68;
    point.dy += (targetY - point.dy) * .68;
  }

  function drawSky(stroke, decay) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sky, -skyPadding, -skyPadding);
    ctx.imageSmoothingEnabled = true;
    if (!stroke && !dustMoving) return;

    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const dot of dust) {
      displace(dot, dot.x, dot.y, stroke, decay);
      if (!dot.dx && !dot.dy) continue;
      left = Math.min(left, dot.x + Math.min(0, dot.dx));
      top = Math.min(top, dot.y + Math.min(0, dot.dy));
      right = Math.max(right, dot.x + Math.max(0, dot.dx));
      bottom = Math.max(bottom, dot.y + Math.max(0, dot.dy));
    }

    dustMoving = left <= right;
    if (!dustMoving) return;
    left = Math.floor(left) - 3;
    top = Math.floor(top) - 3;
    right = Math.ceil(right) + 4;
    bottom = Math.ceil(bottom) + 4;

    // 复用缓存的静止雾层，只重画鼠标经过区域内的颗粒。
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, bottom - top);
    ctx.clip();
    ctx.drawImage(fog, -skyPadding, -skyPadding, sky.width, sky.height);
    for (const dot of dust) {
      const x = dot.x + dot.dx;
      const y = dot.y + dot.dy;
      if (x < left - 3 || x > right || y < top - 3 || y > bottom) continue;
      ctx.fillStyle = dot.color;
      ctx.globalAlpha = dot.alpha;
      ctx.fillRect(x, y, dot.size, dot.thickness);
    }
    ctx.restore();
  }

  function drawOuterHalo(stroke, decay) {
    ctx.fillStyle = "#bfb4a3";
    for (const { u, crest, alpha, band } of haloColumns) {
      // 较缓的一层波动先在中心出现，再沿弧线传向两侧。
      const swell = .023 * Math.sin(time * 1.23 - Math.abs(u) * 23)
        + .011 * Math.sin(u * 34 + time * 1.48)
        + .008 * Math.sin(u * 61 - time * 2.21);
      const edge = crest + swell;
      const fold = edge * .83 + .011 * Math.sin(u * 26 - time * 1.09);

      for (const point of band) {
        if (stroke || point.dx || point.dy) displace(point, point.x, point.y, stroke, decay);
        const fade = Math.max(0, Math.min(1, (edge + .019 - point.rise) / .039));
        const shoulder = Math.max(0, 1 - Math.abs(point.rise - fold) / .065);
        const light = alpha * point.alpha * fade * (.033 + .22 * shoulder);
        if (light < .015) continue;
        ctx.globalAlpha = light;
        ctx.fillRect(point.x + point.dx, point.y + point.dy, point.size, point.size);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawMotes(stroke, decay) {
    ctx.fillStyle = "#f5eadd";
    for (const mote of motes) {
      const phase = time * mote.speed;
      const sway = Math.sin(phase + mote.phase);
      const rise = Math.sin(phase * .86 - mote.phase);
      const x = mote.x + (sway - Math.sin(mote.phase)) * (3.5 + 2.5 * mote.response);
      const y = mote.y + (rise + Math.sin(mote.phase)) * (1.8 + 1.7 * mote.response);
      displace(mote, x, y, stroke, decay);
      ctx.globalAlpha = mote.alpha * (.84 + .25 * Math.sin(phase * 1.4 + mote.phase));
      ctx.fillRect(x + mote.dx, y + mote.dy, mote.size, mote.thickness * .88);
    }
    ctx.globalAlpha = 1;
  }

  function drawStars(stroke, decay) {
    ctx.fillStyle = "#eadfd2";
    for (const star of stars) {
      displace(star, star.x, star.y, stroke, decay);
      const x = star.x + star.dx;
      const y = star.y + star.dy;
      const pulse = Math.sin(time * (2.15 + 1.95 * star.response) + star.phase);
      const alpha = star.alpha * (.72 + .35 * pulse);
      if (star.response > .93) {
        ctx.globalAlpha = alpha * .22;
        ctx.fillRect(x - 1.65, y - .19, 3.3, .38);
        ctx.fillRect(x - .19, y - 1.65, .38, 3.3);
      }
      ctx.globalAlpha = alpha;
      ctx.fillRect(x - star.size / 2, y - star.size / 2, star.size, star.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawReflection(x, y) {
    const spread = width * (.22 + .009 * Math.sin(time * .6));
    ctx.save();
    ctx.translate(x, y + height * .024);
    ctx.scale(spread, height * .052);
    ctx.fillStyle = reflectionLight;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();

    // 水面把靠近地平线的暖光拉成短横纹，越近越碎、越窄。
    for (const [index, band] of surfaceBands.entries()) {
      const swell = Math.sin(time * (1.16 + index * .22) + index * 2.2);
      ctx.save();
      ctx.translate(x + width * (.016 * Math.sin(index * 2.9) + .005 * swell),
        y + height * band.depth + swell * 1.3);
      ctx.scale(width * band.width * (1 + .065 * swell), Math.max(1, height * band.thickness));
      ctx.fillStyle = surfaceLight;
      ctx.globalAlpha = band.opacity * (1 + .16 * swell);
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }

    for (let strip = 0; strip < 17; strip++) {
      const depth = (strip + .8) / 18;
      const wave = Math.sin(time * 1.3 + strip * 1.71);
      const spread = width * (.071 + .098 * random(strip, 0, 4)) * (1 - .62 * depth);
      const right = x + width * .014 * Math.sin(strip * 3) + wave * 4;
      const top = y + height * (.008 + .069 * depth ** 1.35);
      ctx.save();
      ctx.translate(right, top);
      ctx.scale(spread, .6 + 2.2 * depth);
      ctx.globalAlpha = (1 - depth) * (.36 + .38 * random(strip, 0, 2) + .10 * wave);
      ctx.fillStyle = reflectionLight;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
  }

  function foregroundFlash(point) {
    if (!point.foregroundLight) return 0;

    // 每轮的起点、长短和峰值都重新取样，位置仍沿着同一条透视线。
    const clock = time * point.flashRate + point.flashPhase;
    const turn = Math.floor(clock);
    const seed = point.flashSeed;
    const start = .035 + .59 * random(seed, turn, 53);
    const duration = .105 + .235 * random(seed, turn, 54);
    const progress = (clock - turn - start) / duration;
    const quiet = .079 * point.foregroundLight;
    if (progress < 0 || progress >= 1) return quiet;

    const ramp = progress < .22 ? progress / .22 : (1 - progress) / .78;
    const flash = ramp * ramp * (3 - 2 * ramp);
    const strength = .17 + .46 * random(seed, turn, 55);
    return quiet + point.foregroundLight * strength * flash;
  }

  // Leave the sea renderer in charge of the particles and their shared flash clock.
  function foregroundStars() {
    return points
      .filter(point => point.foregroundLight && point.depth <= 1 && Math.abs(point.x) < width / 2)
      .map(point => ({
        x: .5 + point.x / width,
        y: (horizon + point.y) / height,
        size: point.size,
        star: point.star,
        response: point.response,
        foregroundLight: point.foregroundLight,
        flashSeed: point.flashSeed,
        flashPhase: point.flashPhase,
        flashRate: point.flashRate
      }));
  }

  function drawSea(stroke, decay) {
    const waveClock = time * 1.62;
    const rippleClock = time * 1.38;
    const twinkleClock = time * 3.3;
    const mid = width / 2;
    ctx.fillStyle = "#e9ddca";

    for (const point of points) {
      const swell = Math.sin(point.phase - waveClock);
      const ripple = Math.sin(point.ripple + rippleClock);
      const flicker = Math.sin(twinkleClock + point.flicker);
      const crest = .58 * swell + .42 * ripple;
      const sparkle = Math.max(0, (crest + .20) * .91);
      const x = mid + point.x + (swell - .45 * ripple) * (.55 + 1.85 * point.depth);
      const y = horizon + point.y - crest * point.amplitude + flicker * (.36 + .78 * point.depth);
      displace(point, x, y, stroke, decay);
      const px = x + point.dx;
      const py = y + point.dy;
      if (px < -3 || px > width + 3 || py > height + 3) continue;

      const glint = point.reflect * gaussian((x - mid) / point.reflectionWidth) * (.07 + .25 * sparkle);
      const twinkle = .87 + .19 * flicker;
      const star = point.star * (.48 + .52 * sparkle);
      const flash = foregroundFlash(point);
      ctx.globalAlpha = Math.min(.91, (point.light * (.39 + .83 * sparkle) + glint + star) * twinkle + flash);
      const size = point.size * (.88 + .22 * sparkle) + flash * .37;
      const dashHeight = size * point.flatten * (.93 + .17 * point.depth + .27 * sparkle);
      ctx.fillRect(px, py, size * (1.08 - .29 * point.depth), dashHeight);
    }

    ctx.globalAlpha = 1;
  }

  function paint(stroke, decay = 1) {
    ctx.fillStyle = "#0d0d0d";
    ctx.fillRect(0, 0, width, height);
    drawSky(stroke, decay);
    drawOuterHalo(stroke, decay);
    drawMotes(stroke, decay);
    drawStars(stroke, decay);
    drawReflection(width / 2, horizon);
    drawSea(stroke, decay);
    ctx.fillStyle = grain;
    ctx.fillRect(0, 0, width, height);
  }

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    horizon = height * horizonRatio;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    resetPointer();
    buildSky();
    buildOuterHalo();
    buildStars();
    buildSea();
    paint();
  }

  function takeStroke() {
    const x = pointer.fromX;
    const y = pointer.fromY;
    const vx = pointer.x - x;
    const vy = pointer.y - y;
    const length = Math.hypot(vx, vy);
    if (!pointer.inside || length === 0) return;

    pointer.fromX = pointer.x;
    pointer.fromY = pointer.y;
    return {
      x, y, length,
      ux: vx / length, uy: vy / length,
      strength: 3 + Math.min(6, length * .6),
      left: Math.min(x, pointer.x) - pointerRadius,
      right: Math.max(x, pointer.x) + pointerRadius,
      top: Math.min(y, pointer.y) - pointerRadius,
      bottom: Math.max(y, pointer.y) + pointerRadius
    };
  }

  function render(now) {
    frameId = requestAnimationFrame(render);
    const elapsed = lastFrame === undefined ? 16.7 : now - lastFrame;
    if (elapsed < 13) return;
    lastFrame = now;

    const step = Math.min(elapsed, 50) / 1000;
    time += step;
    paint(takeStroke(), Math.exp(-step * 6.8));
  }

  function resetPointer() {
    pointer.inside = false;
  }

  function syncMotion() {
    cancelAnimationFrame(frameId);
    frameId = lastFrame = undefined;
    if (reducedMotion.matches || document.hidden) {
      resetPointer();
      for (const layer of [dust, motes, stars, points, ...haloColumns.map(column => column.band)]) {
        for (const point of layer) point.dx = point.dy = 0;
      }
      dustMoving = false;
      if (!document.hidden) paint();
      return;
    }
    frameId = requestAnimationFrame(render);
  }

  window.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" || reducedMotion.matches) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (!pointer.inside) {
      pointer.fromX = pointer.x;
      pointer.fromY = pointer.y;
      pointer.inside = true;
    }
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", resetPointer);
  window.addEventListener("blur", resetPointer);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", syncMotion);
  reducedMotion.addEventListener("change", syncMotion);

  resize();
  syncMotion();
  window.particleOcean = { foregroundStars, foregroundFlash };
})();
