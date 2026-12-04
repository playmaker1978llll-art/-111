(() => {
  const view = document.getElementById("organization-view");
  const workspace = view.querySelector(".org-workspace");
  const islands = document.getElementById("org-islands");
  const preview = document.getElementById("org-preview");
  const cover = document.getElementById("org-cover-image");
  const railControls = document.getElementById("org-rail-controls");
  const directoryHeader = document.getElementById("org-directory-header");
  const directoryTitle = document.getElementById("org-directory-title");
  const directoryCount = document.getElementById("org-directory-count");
  const empty = document.getElementById("org-empty");
  const selection = document.getElementById("org-selection");
  const selectionName = document.getElementById("org-selection-name");
  const selectionDescription = document.getElementById("org-selection-description");
  const createAction = document.getElementById("org-create-action");
  const mine = document.getElementById("org-mine");
  const all = document.getElementById("org-all");
  const mineCount = document.getElementById("org-mine-count");
  const allCount = document.getElementById("org-all-count");
  const status = document.getElementById("org-status");
  const dialog = document.getElementById("org-create-dialog");
  const form = document.getElementById("org-create-form");
  const fileInput = document.getElementById("org-file-input");
  const filePreview = document.getElementById("org-file-preview");
  const formStatus = document.getElementById("org-create-status");
  const submit = document.getElementById("org-create-submit");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const useStore = window.communityStorage.run;
  const defaultCover = cover.getAttribute("src");
  const createRecord = { id: "create", name: "创建组织", description: "" };
  const palettes = [
    ["#708c80", "#354c50", "#4e6863", "#acb391", "#eac986"],
    ["#8797a5", "#374b5b", "#526976", "#afc8ca", "#e0be91"],
    ["#9d947a", "#514a4b", "#665c4b", "#e0c394", "#f4dbad"],
    ["#7b839f", "#43465d", "#595d77", "#a5afc4", "#e9c2ac"]
  ];

  const tiles = [];
  const profile = window.initOrganizationProfile(saveProfile);
  let selected = createRecord.id;
  let mode = "orbit";
  let profileId;
  let profileAbout = false;
  const profileRoute = new URLSearchParams(location.search);
  let directoryOpener;
  let draftURL;
  let submitting = false;

  function paintIsland(record) {
    const icon = document.createElement("canvas");
    icon.width = 64;
    icon.height = 42;
    const ctx = icon.getContext("2d");
    const isCreate = record.id === createRecord.id;
    const [land, shade, stone, detail, light] = isCreate
      ? ["#a7abb3", "#474f60", "#64707c", "#cad1cf", "#f4ddab"]
      : palettes[(record.id - 1) % palettes.length];

    function face(color, vertices) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(...vertices[0]);
      for (let i = 1; i < vertices.length; i++) ctx.lineTo(...vertices[i]);
      ctx.closePath();
      ctx.fill();
    }

    face(shade, [[5, 21], [32, 34], [59, 21], [59, 27], [33, 40], [5, 28]]);
    face(stone, [[5, 21], [32, 34], [33, 40], [5, 28]]);
    face(land, [[5, 21], [31, 7], [59, 21], [32, 35]]);
    face(detail, [[5, 21], [31, 7], [59, 21], [31, 9]]);

    ctx.fillStyle = stone;
    for (let y = 13; y <= 32; y += 3) {
      const border = 2 * Math.abs(22 - y) + 9;
      for (let x = border; x < 64 - border; x += 3) {
        if ((x * 7 + y * 13) % 11 < 4) ctx.fillRect(x, y, 2, 1);
      }
    }

    if (!isCreate && record.id % 3 === 2) {
      face("#547a91", [[10, 22], [22, 15], [48, 28], [35, 34]]);
      face("#809fa5", [[14, 23], [22, 18], [40, 28], [34, 31]]);
      face(stone, [[25, 20], [30, 17], [45, 25], [40, 28]]);
      ctx.fillStyle = light;
      ctx.fillRect(28, 18, 2, 2);
      ctx.fillRect(38, 24, 2, 2);
      ctx.fillStyle = detail;
      ctx.fillRect(38, 14, 5, 4);
    } else if (!isCreate && record.id % 3 === 0) {
      face(stone, [[15, 24], [25, 14], [36, 20], [30, 29]]);
      face(detail, [[25, 14], [36, 20], [31, 22], [24, 20]]);
      face(shade, [[31, 25], [44, 15], [53, 23], [43, 31]]);
      face(land, [[44, 15], [53, 23], [42, 23], [37, 21]]);
      ctx.fillStyle = light;
      ctx.fillRect(25, 20, 2, 1);
      ctx.fillRect(42, 23, 2, 1);
    } else if (!isCreate) {
      const left = 18 + record.id % 7;
      face(detail, [[left, 18], [left + 9, 13], [left + 20, 18], [left + 11, 23]]);
      face(stone, [[left, 18], [left + 11, 23], [left + 11, 29], [left, 24]]);
      face(shade, [[left + 11, 23], [left + 20, 18], [left + 20, 24], [left + 11, 29]]);
      ctx.fillStyle = light;
      ctx.fillRect(left + 5, 22, 2, 2);
      ctx.fillRect(left + 15, 22, 2, 2);
      ctx.fillStyle = shade;
      ctx.fillRect(46, 18, 3, 6);
      ctx.fillStyle = detail;
      ctx.fillRect(45, 18, 5, 2);
    }
    return icon;
  }

  function animateRailEmbers(canvas, index) {
    const context = canvas.getContext("2d");
    if (!context) return;
    const link = canvas.parentElement;
    let embers = [];
    let pointer;
    let frame;
    let lastFrame = -Infinity;

    function seedEmbers(width, height) {
      const centerX = width / 2;
      const centerY = height / 2;
      let seed = 1709 + index * 6431;
      const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const next = [];
      for (let y = 4; y < height - 4; y += 3) {
        for (let x = 4; x < width - 4; x += 3) {
          const radius = Math.hypot((x - centerX) / (width * .39), (y - centerY) / (height * .29));
          const density = Math.max(0, 1 - Math.abs(radius - .93) / .43);
          if (random() > density) continue;
          next.push({
            x: x + random() * 1.5 - .75,
            y: y + random() * 1.5 - .75,
            phase: random(),
            speed: .64 + random() * 1.3,
            lift: (1.3 + random() * 4.7) * (y < centerY ? 1 : .55),
            bend: (random() - .5) * 5,
            size: random() < .56 ? 1 : 2,
            density
          });
        }
      }
      return next;
    }

    function draw(now) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#020706";
      for (const ember of embers) {
        const cycle = ember.phase + now * ember.speed;
        const age = cycle - Math.floor(cycle);
        const glow = Math.sin(age * Math.PI) ** 1.3;
        const near = pointer ? Math.max(0, 1 - Math.hypot(ember.x - pointer.x, ember.y - pointer.y) / 16) : 0;
        const curl = Math.sin(age * 6.3 + ember.phase * 4) * ember.bend;
        const lift = ember.lift * age * (1 + near * .7);
        context.globalAlpha = Math.min(1, ember.density * glow * (.92 + near * .44));
        context.fillRect(Math.round(ember.x + curl + near * ember.bend), Math.round(ember.y - lift),
          ember.size, ember.size);
      }
      context.globalAlpha = 1;
    }

    function render(now) {
      if (now - lastFrame >= 30) {
        draw(now / 1000);
        lastFrame = now;
      }
      frame = requestAnimationFrame(render);
    }

    function sync() {
      cancelAnimationFrame(frame);
      pointer = undefined;
      const { clientWidth: width, clientHeight: height } = canvas;
      if (!width || !height || document.hidden) return;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        embers = seedEmbers(width, height);
      }
      lastFrame = -Infinity;
      draw(0);
      if (!reducedMotion.matches) frame = requestAnimationFrame(render);
    }

    link.addEventListener("pointermove", event => {
      if (reducedMotion.matches || event.pointerType === "touch") return;
      const { left, top } = canvas.getBoundingClientRect();
      pointer = { x: event.clientX - left, y: event.clientY - top };
    });
    link.addEventListener("pointerleave", () => { pointer = undefined; });
    new ResizeObserver(sync).observe(canvas);
    document.addEventListener("visibilitychange", sync);
    reducedMotion.addEventListener("change", sync);
  }

  function createTile(record) {
    const button = document.createElement("button");
    const art = document.createElement("span");
    const name = document.createElement("span");
    button.type = "button";
    button.className = "org-island";
    button.setAttribute("aria-label", record.name);
    art.className = "org-island-art";
    art.setAttribute("aria-hidden", "true");
    art.append(paintIsland(record));
    if (record.id === createRecord.id) {
      const plus = document.createElement("span");
      plus.className = "org-island-add";
      plus.textContent = "+";
      art.append(plus);
    }
    name.className = "org-island-name";
    name.textContent = record.name;
    button.append(art, name);

    const tile = { record, button, art, name, coverURL: record.image ? URL.createObjectURL(record.image) : defaultCover };
    button.addEventListener("click", () => {
      if (mode === "orbit") {
        if (record.id === createRecord.id && selected === createRecord.id) openCreate();
        else selectIsland(record.id);
      } else {
        changeMode("orbit", record.id);
      }
    });
    button.addEventListener("keydown", event => {
      if (mode !== "orbit" || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      const offset = event.key === "ArrowLeft" ? -1 : 1;
      const target = tiles[tiles.indexOf(tile) + offset];
      if (!target) return;
      selectIsland(target.record.id);
      target.button.focus();
    });
    return tile;
  }

  function updateTiles() {
    const activeIndex = tiles.findIndex(tile => tile.record.id === selected);
    const inOrbit = mode === "orbit";
    for (const [index, { record, button }] of tiles.entries()) {
      const slot = index - activeIndex;
      const distance = Math.abs(slot);
      button.hidden = inOrbit ? distance > 4 : mode !== "all" || record.id === createRecord.id;
      button.style.setProperty("--slot", slot);
      button.style.setProperty("--distance", distance);
      if (inOrbit) {
        button.tabIndex = slot === 0 ? 0 : -1;
        button.setAttribute("aria-current", String(slot === 0));
      } else {
        button.tabIndex = 0;
        button.removeAttribute("aria-current");
      }
    }
  }

  function showSelection(direction = 0) {
    const tile = tiles.find(item => item.record.id === selected);
    const creating = selected === createRecord.id;
    selectionName.textContent = tile.record.name;
    selectionDescription.textContent = tile.record.description;
    selectionDescription.hidden = !tile.record.description;
    createAction.hidden = !creating;

    cover.alt = tile.record.image ? tile.record.name + "封面" : "默认组织封面";
    cover.src = tile.coverURL;
    cover.style.setProperty("--cover-enter-x", direction < 0 ? "-12px" : "12px");
    cover.classList.remove("org-cover-enter");
    if (direction && !reducedMotion.matches) {
      cover.getBoundingClientRect();
      cover.classList.add("org-cover-enter");
    }
  }

  function selectIsland(id) {
    if (id === selected) return;
    const previous = tiles.findIndex(tile => tile.record.id === selected);
    selected = id;
    updateTiles();
    showSelection(tiles.findIndex(tile => tile.record.id === id) - previous);
  }

  function updateMode() {
    const inOrbit = mode === "orbit";
    const inProfile = mode === "mine";
    const total = tiles.length - 1;
    const owned = tiles.find(tile => tile.record.mine && tile.record.id === profileId)?.record
      ?? tiles.find(tile => tile.record.mine)?.record;
    view.dataset.mode = mode;
    workspace.hidden = inProfile;
    profile.article.hidden = !inProfile;
    if (inProfile) profile.show(owned, profileAbout);
    directoryHeader.hidden = mode !== "all";
    preview.hidden = railControls.hidden = selection.hidden = !inOrbit;
    directoryCount.textContent = total + " 个组织";
    mineCount.textContent = owned ? "1" : "0";
    allCount.textContent = total;
    empty.hidden = mode !== "all" || total > 0;
    updateTiles();
  }

  async function saveProfile(id, changes) {
    const tile = tiles.find(item => item.record.id === id && item.record.mine);
    if (!tile) throw new Error("Organization is unavailable");
    await useStore("organizations", "readwrite", store => store.put({ ...tile.record, ...changes }));

    if (changes.image !== tile.record.image) {
      const previousCover = tile.coverURL;
      tile.coverURL = changes.image ? URL.createObjectURL(changes.image) : defaultCover;
      if (previousCover.startsWith("blob:")) URL.revokeObjectURL(previousCover);
    }
    Object.assign(tile.record, changes);
    tile.name.textContent = changes.name;
    tile.button.setAttribute("aria-label", changes.name);
    if (mode === "mine" && profileId === id) profile.show(tile.record, profileAbout);
    else if (mode === "orbit" && id === selected) showSelection();
  }

  function animateLayout(previous) {
    const duration = 500;
    for (const { button, art } of tiles) {
      if (button.hidden) continue;
      const next = art.getBoundingClientRect();
      if (!next.width || next.bottom < 0 || next.top > innerHeight) continue;
      const before = previous.get(art);
      if (!before) {
        art.animate([{ opacity: 0, transform: "translateY(14px) scale(.92)" }, { opacity: 1, transform: "none" }],
          { duration: 320, easing: "ease-out" });
        continue;
      }

      // 同一座岛在轨道与网格间复用，根据两次测量的位置移动和缩放。
      const parentScale = next.width / art.offsetWidth;
      const x = (before.left + before.width / 2 - next.left - next.width / 2) / parentScale;
      const y = (before.top + before.height / 2 - next.top - next.height / 2) / parentScale;
      art.animate([
        { transform: `translate(${x}px, ${y}px) scale(${before.width / next.width}, ${before.height / next.height})` },
        { transform: "none" }
      ], { duration, easing: "cubic-bezier(.23,.75,.22,1)" });
    }
    const incoming = mode === "orbit" ? preview : directoryHeader;
    incoming.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 330, easing: "ease-out" });
  }

  function changeMode(nextMode, newSelection = selected) {
    if (nextMode === mode) {
      if (mode === "orbit") selectIsland(newSelection);
      return;
    }
    const animate = !reducedMotion.matches;
    const previous = new Map();
    if (animate) {
      for (const { button, art } of tiles) {
        if (!button.hidden) {
          const rect = art.getBoundingClientRect();
          if (rect.width > 0 && rect.bottom > 0 && rect.top < innerHeight) previous.set(art, rect);
        }
        art.getAnimations().forEach(animation => animation.cancel());
      }
    }

    islands.classList.add("is-arranging");
    selected = newSelection;
    mode = nextMode;
    window.scrollTo(0, 0);
    updateMode();
    if (mode === "orbit") showSelection();
    islands.getBoundingClientRect();
    if (animate && mode !== "mine") animateLayout(previous);
    islands.classList.remove("is-arranging");

    if (mode === "mine") profile.heading.focus({ preventScroll: true });
    else if (mode === "all") directoryTitle.focus({ preventScroll: true });
    else if (directoryOpener) directoryOpener.focus({ preventScroll: true });
  }

  function openProfile(id, about = false) {
    profileId = id;
    profileAbout = about;
    const url = new URL(location.href);
    url.searchParams.set("organization", id);
    if (about) url.searchParams.set("about", "1");
    else url.searchParams.delete("about");
    history.replaceState(null, "", url);
    if (mode === "mine") updateMode();
    else changeMode("mine");
    if (about) profile.scrollToAbout();
  }

  function closeProfile() {
    if (profileAbout) {
      openProfile(profileId);
      window.scrollTo(0, 0);
      profile.heading.focus({ preventScroll: true });
      return;
    }
    const url = new URL(location.href);
    url.searchParams.delete("organization");
    url.searchParams.delete("about");
    history.replaceState(null, "", url);
    profileId = undefined;
    changeMode("orbit");
  }

  function clearDraft() {
    if (draftURL) URL.revokeObjectURL(draftURL);
    draftURL = undefined;
    filePreview.removeAttribute("src");
    filePreview.hidden = true;
  }

  function openCreate() {
    if (submitting) return;
    form.reset();
    clearDraft();
    formStatus.textContent = "";
    dialog.showModal();
  }

  fileInput.addEventListener("change", () => {
    clearDraft();
    formStatus.textContent = "";
    const [file] = fileInput.files;
    if (!file) return;
    draftURL = URL.createObjectURL(file);
    filePreview.src = draftURL;
    filePreview.hidden = false;
  });
  filePreview.addEventListener("error", () => {
    filePreview.hidden = true;
    formStatus.textContent = "无法读取这张图片，请换一张或使用默认封面。";
  });
  cover.addEventListener("error", () => {
    if (!cover.src.endsWith(defaultCover)) cover.src = defaultCover;
  });
  cover.addEventListener("load", () => {
    cover.parentElement.style.setProperty("--org-cover-ratio", cover.naturalWidth / cover.naturalHeight);
  });

  railControls.querySelectorAll(".org-rail-embers").forEach(animateRailEmbers);
  document.getElementById("org-create-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", clearDraft);
  for (const button of view.querySelectorAll("[data-create-organization]")) {
    button.addEventListener("click", openCreate);
  }

  mine.addEventListener("click", async () => {
    if (!(await ready) || view.hidden || mode !== "orbit") return;
    const owned = tiles.find(tile => tile.record.mine);
    if (!owned) {
      status.textContent = "你目前没有组织";
      return;
    }
    status.textContent = "";
    directoryOpener = mine;
    openProfile(owned.record.id);
  });
  all.addEventListener("click", () => {
    directoryOpener = all;
    changeMode("all");
  });
  document.getElementById("org-back").addEventListener("click", () => changeMode("orbit"));
  document.getElementById("org-profile-back").addEventListener("click", closeProfile);

  async function loadOrganizations() {
    try {
      const records = await useStore("organizations", "readonly", store => store.getAll());
      for (const record of records.reverse()) {
        const tile = createTile(record);
        tiles.push(tile);
        islands.append(tile.button);
      }
      updateMode();
      return true;
    } catch {
      status.textContent = "无法读取本地组织，请刷新后重试。";
      return false;
    }
  }

  tiles.push(createTile(createRecord));
  islands.append(tiles[0].button);
  updateMode();
  const ready = loadOrganizations();
  const requestedOrganization = profileRoute.get("organization");
  if (requestedOrganization !== null) {
    ready.then(loaded => {
      if (!loaded) return;
      document.querySelector('[aria-controls="' + view.id + '"]').click();
      const owned = tiles.find(tile => tile.record.mine && String(tile.record.id) === requestedOrganization);
      if (owned) {
        directoryOpener = mine;
        openProfile(owned.record.id, profileRoute.get("about") === "1");
      } else {
        status.textContent = "当前浏览器无法访问这个组织。";
      }
    });
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submitting) return;
    const data = new FormData(form);
    const name = data.get("name").trim();
    if (!name) {
      formStatus.textContent = "请输入组织名称。";
      return;
    }

    const file = data.get("image");
    const image = file.size ? file : undefined;
    submitting = submit.disabled = true;
    formStatus.textContent = "";
    try {
      if (image) await filePreview.decode();
    } catch {
      formStatus.textContent = "无法读取这张图片，请换一张或使用默认封面。";
      submitting = submit.disabled = false;
      return;
    }

    try {
      await ready;
      const record = { name, description: data.get("description").trim(), image, mine: true };
      record.id = await useStore("organizations", "readwrite", store => store.add(record));
      const tile = createTile(record);
      islands.insertBefore(tile.button, tiles[1]?.button || null);
      tiles.splice(1, 0, tile);
      dialog.close();
      changeMode("orbit", record.id);
      updateMode();
      status.textContent = "";
      tile.button.focus({ preventScroll: true });
    } catch {
      formStatus.textContent = "创建失败，请重试。";
    } finally {
      submitting = submit.disabled = false;
    }
  });
})();
