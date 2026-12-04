window.initOrganizationProfile = function initOrganizationProfile(saveProfile) {
  const article = document.querySelector("#org-profile");
  const bar = article.querySelector(".org-profile-bar");
  const heading = document.querySelector("#org-profile-name");
  const intro = document.querySelector("#org-profile-intro");
  const aboutTitle = document.querySelector("#org-profile-about-title");
  const about = document.querySelector("#org-profile-about");
  const overview = document.querySelector("#org-profile-board");
  const overviewTitle = document.querySelector("#org-profile-board-title");
  const edit = document.querySelector("#org-profile-edit");
  const dialog = document.querySelector("#org-profile-dialog");
  const form = document.querySelector("#org-profile-form");
  const fields = form.querySelector(".org-profile-fields");
  const submit = form.querySelector("[type=submit]");
  const close = document.querySelector("#org-profile-edit-close");
  const status = document.querySelector("#org-profile-edit-status");
  const photoTemplate = document.querySelector("#org-profile-photo-field");
  const themeMode = form.elements.namedItem("themeMode");
  const themeColor = form.elements.namedItem("themeColor");
  const themePicker = document.querySelector("#org-profile-theme-picker");
  const themePreview = document.querySelector("#org-profile-theme-preview");
  const defaultThemeColor = "#1e2b25";
  // Pre-sampled from the bundled cover so the same palette works from file://.
  const defaultCoverColor = "#427cac";
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const boards = window.communityBoards;
  const exitPreview = document.querySelector("#org-space-exit-preview");
  const shortcuts = [...article.querySelectorAll("[data-space-panel]")];
  const defaults = {
    aboutTitle: "关于组织",
    aboutText: "把来自不同地方的灵感、作品和记录，收进同一座岛。",
    featureText: "把值得记住的画面留在这里。",
    galleryTitle: "影像档案",
    studyCaption: "创作手记",
    studioCaption: "工作台",
    streetCaption: "街巷",
    detailCaption: "暗处的光",
    reflectionCaption: "镜中的颜色"
  };

  let current;
  let saving = false;
  let previewRevision = 0;
  const textNodes = [...article.querySelectorAll("[data-profile-text]")];
  const slots = [
    ["cover", "更换封面"],
    ["study", "介绍配图一", "studyCaption"],
    ["studio", "介绍配图二", "studioCaption"],
    ["feature", "更换整幅展示图"],
    ["street", "影像一", "streetCaption"],
    ["detail", "影像二", "detailCaption"],
    ["reflection", "影像三", "reflectionCaption"]
  ].map(([key, label, caption]) => {
    const field = photoTemplate.content.cloneNode(true);
    const input = field.querySelector("[type=file]");
    const preview = field.querySelector("img");
    const captionLabel = field.querySelector(".org-profile-caption-field");
    const image = article.querySelector(`[data-profile-photo="${key}"]`);
    field.querySelector("label span").textContent = label;
    input.name = "photo-" + key;
    captionLabel.hidden = !caption;
    if (caption) captionLabel.querySelector("input").name = caption;
    form.querySelector(`[data-edit-photo="${key}"]`).append(field);
    const slot = { key, label, input, preview, image, url: "", draft: "" };
    input.addEventListener("change", () => {
      if (slot.draft) URL.revokeObjectURL(slot.draft);
      const file = input.files[0];
      slot.draft = file ? URL.createObjectURL(file) : "";
      preview.src = slot.draft || image.src;
      if (key === "cover") refreshThemePreview();
    });
    return slot;
  });
  const coverSlot = slots.find(slot => slot.key === "cover");

  const toHex = rgb => "#" + rgb.map(value => Math.round(value).toString(16).padStart(2, "0")).join("");

  function readableBand(color) {
    const channels = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16));
    const luminance = rgb => rgb.reduce((sum, value, index) => {
      const v = value / 255;
      const linear = v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
      return sum + linear * [.2126, .7152, .0722][index];
    }, 0);

    let band = channels;
    // Leave dark choices intact and keep white navigation text legible on light choices.
    while (luminance(band) > .18) band = band.map(value => value * .93);
    return toHex(band);
  }

  function applyTheme(target, accent) {
    const themed = /^#[0-9a-f]{6}$/i.test(accent ?? "");
    target.toggleAttribute("data-themed", themed);
    if (themed) {
      target.style.setProperty("--org-theme-color", accent);
      target.style.setProperty("--org-theme-band", readableBand(accent));
    } else {
      target.style.removeProperty("--org-theme-color");
      target.style.removeProperty("--org-theme-band");
    }
  }

  function sampleCover(image) {
    const canvas = document.createElement("canvas");
    const scale = 60 / Math.max(image.naturalWidth, image.naturalHeight);
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const bins = new Map();
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 128) continue;
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const high = Math.max(r, g, b);
      const chroma = high - Math.min(r, g, b);
      const x = (i / 4 % canvas.width + .5) / canvas.width - .5;
      const y = (Math.floor(i / 4 / canvas.width) + .5) / canvas.height - .5;
      let weight = 1.2 - .4 * Math.hypot(x, y);
      let bucket = 18 + (high >> 5);
      if (chroma >= 22) {
        const hue = high === r ? (g - b) / chroma : high === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma;
        bucket = Math.floor(((hue + 6) % 6) * 3);
        weight *= .55 + chroma / 220;
      } else {
        weight *= .19;
      }
      const bin = bins.get(bucket) ?? { weight: 0, r: 0, g: 0, b: 0 };
      bin.weight += weight;
      bin.r += r * weight;
      bin.g += g * weight;
      bin.b += b * weight;
      bins.set(bucket, bin);
    }
    const dominant = [...bins.values()].sort((a, b) => b.weight - a.weight)[0];
    return dominant && toHex([dominant.r, dominant.g, dominant.b].map(value => value / dominant.weight));
  }

  async function resolveAccent(mode, custom, hasUpload) {
    if (mode === "custom") return custom;
    if (mode !== "cover") return "";
    if (!hasUpload) return defaultCoverColor;
    try {
      await coverSlot.preview.decode();
      return sampleCover(coverSlot.preview) || defaultCoverColor;
    } catch {
      return defaultCoverColor;
    }
  }

  async function refreshThemePreview() {
    const revision = ++previewRevision;
    themePicker.hidden = themeMode.value !== "custom";
    const accent = await resolveAccent(themeMode.value, themeColor.value, coverSlot.input.files.length || current?.image);
    if (revision === previewRevision) applyTheme(themePreview, accent);
  }

  themeMode.addEventListener("change", refreshThemePreview);
  themeColor.addEventListener("input", refreshThemePreview);

  function refreshBoard() {
    const previewing = Boolean(boards.getPreview(current.id));
    edit.hidden = previewing;
    exitPreview.hidden = !previewing;
    if (!overview.hidden) window.showOrganizationBoard(current, overview);
  }

  exitPreview.addEventListener("click", () => {
    boards.setPreview(current.id, null);
    refreshBoard();
    edit.focus({ preventScroll: true });
  });

  window.addEventListener("pageshow", event => {
    if (event.persisted && current && !article.hidden) refreshBoard();
  });

  function show(record, showAbout) {
    current = record;
    overview.hidden = showAbout;
    about.hidden = !showAbout;
    applyTheme(article, record.profile?.theme?.accent);
    heading.textContent = record.name;
    heading.toggleAttribute("data-long-name", [...heading.textContent].length > 8);
    for (const link of shortcuts) link.href = boards.boardURL(link.dataset.spacePanel, record.id);
    refreshBoard();
    updateBar();
    for (const element of textNodes) {
      const key = element.dataset.profileText;
      element.textContent = key === "description"
        ? record.description ?? ""
        : record.profile?.[key] ?? defaults[key];
      element.hidden = element.textContent === "";
    }
    for (const slot of slots) {
      if (slot.url) URL.revokeObjectURL(slot.url);
      const photo = slot.key === "cover" ? record.image : record.profile?.photos?.[slot.key];
      slot.url = photo instanceof Blob ? URL.createObjectURL(photo) : "";
      slot.image.src = slot.url || `community-assets/my-organization/${slot.key}.webp`;
    }
  }

  function updateBar() {
    if (!article.hidden) bar.toggleAttribute("data-scrolled", window.scrollY > 0);
  }
  window.addEventListener("scroll", updateBar, { passive: true });

  document.querySelector("#org-profile-scroll").addEventListener("click", () => {
    const section = about.hidden ? overview : intro;
    const target = about.hidden ? overviewTitle : aboutTitle;
    section.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth" });
    if (!target.hidden) target.focus({ preventScroll: true });
  });
  document.querySelector("#org-profile-top").addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: reducedMotion.matches ? "auto" : "smooth" });
    heading.focus({ preventScroll: true });
  });

  function clearPhotoDrafts() {
    previewRevision++;
    for (const slot of slots) {
      slot.preview.removeAttribute("src");
      if (slot.draft) URL.revokeObjectURL(slot.draft);
      slot.draft = "";
    }
  }

  edit.addEventListener("click", () => {
    if (!current || edit.hidden || saving) return;
    clearPhotoDrafts();
    form.reset();
    form.elements.namedItem("name").value = current.name;
    form.elements.namedItem("description").value = current.description ?? "";
    themeMode.value = current.profile?.theme?.mode ?? "default";
    themeColor.value = current.profile?.theme?.custom ?? defaultThemeColor;
    for (const [key, value] of Object.entries(defaults)) {
      form.elements.namedItem(key).value = current.profile?.[key] ?? value;
    }
    for (const slot of slots) slot.preview.src = slot.image.src;
    status.textContent = "";
    dialog.showModal();
    refreshThemePreview();
  });

  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => {
    if (saving) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    if (!dialog.open) clearPhotoDrafts();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!current || saving) return;
    const data = new FormData(form);
    const name = data.get("name").trim();
    if (!name) {
      status.textContent = "请输入组织名称。";
      return;
    }

    saving = close.disabled = submit.disabled = fields.inert = true;
    status.textContent = "";
    try {
      const profile = { ...current.profile, photos: { ...current.profile?.photos } };
      for (const key of Object.keys(defaults)) profile[key] = data.get(key).trim();
      let image = current.image;
      for (const slot of slots) {
        const replacement = data.get(slot.input.name);
        if (!replacement.size) continue;
        try {
          await slot.preview.decode();
        } catch {
          status.textContent = `无法读取「${slot.label}」选中的图片，请换一张。`;
          return;
        }
        if (slot.key === "cover") image = replacement;
        else profile.photos[slot.key] = replacement;
      }

      const mode = data.get("themeMode");
      const custom = data.get("themeColor");
      profile.theme = { mode, custom, accent: await resolveAccent(mode, custom, image) };
      await saveProfile(current.id, { name, description: data.get("description").trim(), image, profile });
      dialog.close();
    } catch {
      status.textContent = "保存失败，请重试。";
    } finally {
      saving = close.disabled = submit.disabled = fields.inert = false;
    }
  });

  return {
    article, heading, show,
    scrollToAbout() { intro.scrollIntoView({ behavior: "instant" }); }
  };
};
