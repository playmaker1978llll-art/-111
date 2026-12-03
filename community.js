(() => {
  const sections = {
    chat: {
      name: "聊天室",
      cover: { src: "community-assets/chat-cover.webp", alt: "暮色中的海边信号站" },
      empty: "还没有消息，先打个招呼吧。"
    },
    forum: {
      name: "论坛",
      cover: { src: "horizon-gallery/assets/scene-3.webp", alt: "余晖照着层叠的山脉" },
      empty: "还没有帖子，发起第一个话题吧。"
    }
  };

  const screen = document.querySelector("#cover-screen");
  const connector = document.querySelector(".selection-line");
  const line = connector.getContext("2d");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const viewTabList = document.querySelector(".view-tabs");
  const viewTabs = [...viewTabList.querySelectorAll(".view-tab")];
  const viewPill = document.querySelector("#view-pill");
  const pill = viewPill.getContext("2d");
  const chatChoice = document.querySelector(".channel-chat");
  const choices = [...document.querySelectorAll(".channel")];
  const title = document.querySelector("#section-name");
  const enterLabel = document.querySelector("#enter-label");
  const dialog = document.querySelector("#section-dialog");
  const dialogName = document.querySelector("#dialog-name");
  const entryForm = document.querySelector("#entry-form");
  const postTitleLabel = document.querySelector("#post-title-label");
  const postTitle = document.querySelector("#post-title");
  const entryBody = document.querySelector("#entry-body");
  const sendEntry = document.querySelector("#send-entry");
  const entryStatus = document.querySelector("#entry-status");
  const entries = document.querySelector("#entries");
  const empty = document.querySelector("#entries-empty");
  const useStore = window.communityStorage.run;

  const formatTime = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  let active;
  let customCover;
  let imageRevision = 0;
  let dialogRevision = 0;
  let connectorTarget;
  let connectorTip;
  let connectorFrame;
  let activeView = viewTabs[0];
  let pillEdges;
  let pillFrame;

  async function decodeCover(asset) {
    const photo = new Image();
    photo.alt = asset.alt;
    photo.src = asset.src;
    await photo.decode();
    return photo;
  }

  async function showCover() {
    const revision = ++imageRevision;
    const asset = active === "chat" && customCover ? customCover : sections[active].cover;
    try {
      const photo = await decodeCover(asset);
      if (revision !== imageRevision) return;

      photo.id = "cover-image";
      screen.style.setProperty("--cover-ratio", photo.naturalWidth / photo.naturalHeight);
      screen.replaceChildren(photo);
    } catch {
      if (revision === imageRevision) screen.replaceChildren();
    }
  }

  function drawViewPill(left, right) {
    const top = activeView.offsetTop;
    const height = activeView.offsetHeight;
    const radius = height / 2;
    const middle = (left + right) / 2;
    const neck = Math.min(activeView.offsetWidth * .23, (right - left - height) / 2);
    const pinch = radius * .66 * Math.min(1, Math.max(0, (right - left - activeView.offsetWidth) / (activeView.offsetWidth * .70)));
    const bottom = top + height;

    pill.clearRect(0, 0, viewPill.clientWidth, viewPill.clientHeight);
    pill.beginPath();
    pill.moveTo(left + radius, top);
    pill.lineTo(middle - neck, top);
    pill.quadraticCurveTo(middle - neck * .38, top, middle - neck * .20, top + pinch);
    pill.quadraticCurveTo(middle, top + pinch * 1.13, middle + neck * .20, top + pinch);
    pill.quadraticCurveTo(middle + neck * .38, top, middle + neck, top);
    pill.lineTo(right - radius, top);
    pill.arc(right - radius, top + radius, radius, -Math.PI / 2, Math.PI / 2);
    pill.lineTo(middle + neck, bottom);
    pill.quadraticCurveTo(middle + neck * .38, bottom, middle + neck * .20, bottom - pinch);
    pill.quadraticCurveTo(middle, bottom - pinch * 1.13, middle - neck * .20, bottom - pinch);
    pill.quadraticCurveTo(middle - neck * .38, bottom, middle - neck, bottom);
    pill.lineTo(left + radius, bottom);
    pill.arc(left + radius, top + radius, radius, Math.PI / 2, Math.PI * 1.5);
    pill.closePath();
    pill.fillStyle = "#f8f8f8";
    pill.fill();
    pillEdges = { left, right };
  }

  function positionViewPill(animate) {
    if (!pill) return;
    cancelAnimationFrame(pillFrame);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = viewPill.clientWidth;
    const height = viewPill.clientHeight;
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (viewPill.width !== pixelWidth || viewPill.height !== pixelHeight) {
      viewPill.width = pixelWidth;
      viewPill.height = pixelHeight;
    }
    pill.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
    const left = activeView.offsetLeft;
    const right = left + activeView.offsetWidth;
    const from = pillEdges;
    viewTabList.dataset.animated = "true";

    if (!animate || reducedMotion.matches || !from) {
      drawViewPill(left, right);
      return;
    }

    const moveRight = left + right > from.left + from.right;
    let start;
    function advance(now) {
      start ??= now;
      const progress = Math.min(1, (now - start) / 420);
      // 前端先拉到新选项，后端再收拢，轮廓在中间拉出一道细腰。
      const lead = 1 - (1 - Math.min(1, progress / .69)) ** 3;
      const delay = Math.max(0, (progress - .22) / .78);
      const tail = delay * delay * (3 - 2 * delay);
      drawViewPill(
        from.left + (left - from.left) * (moveRight ? tail : lead),
        from.right + (right - from.right) * (moveRight ? lead : tail)
      );
      if (progress < 1) pillFrame = requestAnimationFrame(advance);
    }
    pillFrame = requestAnimationFrame(advance);
  }

  function switchView(tab) {
    if (tab === activeView) return;
    activeView = tab;
    for (const option of viewTabs) {
      const selected = option === tab;
      const panel = document.getElementById(option.getAttribute("aria-controls"));
      option.setAttribute("aria-selected", String(selected));
      option.tabIndex = selected ? 0 : -1;
      panel.hidden = !selected;
      panel.classList.toggle("view-enter", selected);
    }
    window.scrollTo(0, 0);
    positionViewPill(true);
    if (tab.id === "home-tab" && connectorTarget) connectTo(connectorTarget, false);
  }

  for (const [index, tab] of viewTabs.entries()) {
    tab.addEventListener("click", () => switchView(tab));
    tab.addEventListener("keydown", event => {
      let next;
      if (event.key === "ArrowLeft") next = viewTabs[(index - 1 + viewTabs.length) % viewTabs.length];
      if (event.key === "ArrowRight") next = viewTabs[(index + 1) % viewTabs.length];
      if (event.key === "Home") next = viewTabs[0];
      if (event.key === "End") next = viewTabs.at(-1);
      if (!next) return;
      event.preventDefault();
      switchView(next);
      next.focus();
    });
  }

  function drawConnector(choice, from, elapsed = 0, swingStrength = 0) {
    const bounds = connector.getBoundingClientRect();
    const card = choice.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(bounds.width * dpr);
    const height = Math.round(bounds.height * dpr);
    if (!width || !height) return;
    if (connector.width !== width || connector.height !== height) {
      connector.width = width;
      connector.height = height;
    }

    const anchorX = bounds.width / 2;
    const anchorY = 4;
    const cardX = card.left + card.width / 2 - bounds.left;
    const cardY = card.top - bounds.top;
    const reach = from ? 1 - (1 - Math.min(1, elapsed / 76)) ** 2 : 1;
    const x = from ? from.x + (cardX - anchorX - from.x) * reach : cardX - anchorX;
    const y = from ? from.y + (cardY - anchorY - from.y) * reach : cardY - anchorY;
    const bend = Math.sin(elapsed / 42) * Math.exp(-elapsed / 120) * swingStrength;
    connectorTip = { x, y };

    line.setTransform(width / bounds.width, 0, 0, height / bounds.height, 0, 0);
    line.clearRect(0, 0, bounds.width, bounds.height);
    line.beginPath();
    line.moveTo(anchorX, anchorY);
    line.bezierCurveTo(
      anchorX + x * .12 + bend, anchorY + y * .35,
      anchorX + x * .82 - bend * .48, anchorY + y * .71,
      anchorX + x, anchorY + y
    );
    line.lineWidth = 1;
    line.strokeStyle = "#d9d9d9a3";
    line.stroke();

    line.fillStyle = "#e3e3e3";
    for (const [cx, cy] of [[anchorX, anchorY], [anchorX + x, anchorY + y]]) {
      line.beginPath();
      line.arc(cx, cy, 1.55, 0, Math.PI * 2);
      line.fill();
    }
  }

  function connectTo(choice, animate) {
    if (!line) return;
    connectorTarget = choice;
    cancelAnimationFrame(connectorFrame);
    connectorFrame = undefined;
    if (!animate || reducedMotion.matches || !connectorTip) {
      drawConnector(choice);
      return;
    }

    const from = connectorTip;
    const bounds = connector.getBoundingClientRect();
    const card = choice.getBoundingClientRect();
    const travel = card.left + card.width / 2 - (bounds.left + bounds.width / 2 + from.x);
    const swingStrength = Math.sign(travel) * Math.min(30, Math.abs(travel) * .25);
    let start;
    function follow(now) {
      start ??= now;
      const elapsed = now - start;
      const moving = elapsed < 420
        || choice.getAnimations().some(animation => animation.transitionProperty === "transform" && animation.playState === "running");
      if (moving) {
        drawConnector(choice, from, elapsed, swingStrength);
        connectorFrame = requestAnimationFrame(follow);
      } else {
        drawConnector(choice);
        connectorFrame = undefined;
      }
    }
    connectorFrame = requestAnimationFrame(follow);
  }

  window.addEventListener("resize", () => {
    if (connectorTarget && connectorFrame === undefined) drawConnector(connectorTarget);
    positionViewPill(false);
  });
  reducedMotion.addEventListener("change", () => {
    if (connectorTarget) connectTo(connectorTarget, false);
    positionViewPill(false);
  });

  function select(section) {
    if (section === active) return;
    const animate = active !== undefined;
    active = section;
    const selected = sections[section];
    const selectedIndex = choices.findIndex(choice => choice.dataset.section === section);
    title.textContent = selected.name;
    enterLabel.textContent = "进入" + selected.name;
    for (const [index, choice] of choices.entries()) {
      const slot = index - selectedIndex;
      const distance = Math.abs(slot);
      choice.style.setProperty("--slot", slot);
      choice.style.setProperty("--distance", distance);
      choice.toggleAttribute("data-outside", distance >= 4);
      choice.setAttribute("aria-pressed", String(slot === 0));
    }
    connectTo(choices[selectedIndex], animate);
    showCover();
  }

  async function restoreSavedCover() {
    let src;
    try {
      const saved = await useStore("settings", "readonly", store => store.get("chat-cover"));
      if (!saved) return;

      src = URL.createObjectURL(saved);
      const asset = { src, alt: "自定义聊天室封面" };
      await decodeCover(asset);
      customCover = asset;
      chatChoice.style.setProperty("--chat-thumbnail", `url("${src}")`);
      if (active === "chat") showCover();
    } catch {
      if (src) URL.revokeObjectURL(src);
    }
  }

  for (const [index, choice] of choices.entries()) {
    choice.addEventListener("click", () => select(choice.dataset.section));
    choice.addEventListener("keydown", event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const step = event.key === "ArrowLeft" ? -1 : 1;
      const next = choices[(index + step + choices.length) % choices.length];
      select(next.dataset.section);
      next.focus();
    });
  }

  function renderEntry(entry) {
    const item = document.createElement("article");
    item.className = "entry";
    if (entry.title) {
      const name = document.createElement("h3");
      name.textContent = entry.title;
      item.append(name);
    }
    const time = document.createElement("time");
    time.dateTime = new Date(entry.created).toISOString();
    time.textContent = formatTime.format(entry.created);
    const body = document.createElement("p");
    body.textContent = entry.body;
    item.append(time, body);
    return item;
  }

  async function loadEntries(section, revision) {
    const history = await useStore("entries", "readonly", store => store.index("section").getAll(section));
    if (!dialog.open || revision !== dialogRevision) return;

    if (section === "forum") history.reverse();
    entries.replaceChildren(...history.map(renderEntry));
    empty.textContent = sections[section].empty;
    empty.hidden = history.length > 0;
    const content = entries.parentElement;
    content.scrollTop = section === "chat" ? content.scrollHeight : 0;
  }

  document.querySelector("#enter-section").addEventListener("click", async () => {
    const section = active;
    const revision = ++dialogRevision;
    const isForum = section === "forum";
    dialogName.textContent = sections[section].name;
    postTitleLabel.hidden = !isForum;
    postTitle.required = isForum;
    entryBody.placeholder = isForum ? "写下你的想法" : "输入消息";
    entryBody.setAttribute("aria-label", isForum ? "帖子正文" : "消息内容");
    sendEntry.textContent = isForum ? "发布帖子" : "发送";
    sendEntry.disabled = false;
    entryForm.reset();
    entryStatus.textContent = "";
    empty.hidden = true;
    entries.replaceChildren();
    dialog.showModal();
    try {
      await loadEntries(section, revision);
    } catch {
      if (dialog.open && revision === dialogRevision) entryStatus.textContent = "当前浏览器无法读取本地记录。";
    }
  });

  entryForm.addEventListener("submit", async event => {
    event.preventDefault();
    const section = active;
    const revision = dialogRevision;
    const body = entryBody.value.trim();
    const name = section === "forum" ? postTitle.value.trim() : "";
    if (!body || (section === "forum" && !name)) {
      entryStatus.textContent = section === "forum" ? "请填写标题和正文。" : "请输入消息内容。";
      return;
    }

    sendEntry.disabled = true;
    entryStatus.textContent = "";
    try {
      await useStore("entries", "readwrite", store => store.add({ section, title: name, body, created: Date.now() }));
    } catch {
      if (dialog.open && revision === dialogRevision) {
        entryStatus.textContent = "保存失败，请重试。";
        sendEntry.disabled = false;
      }
      return;
    }

    if (!dialog.open || revision !== dialogRevision) return;
    entryForm.reset();
    sendEntry.disabled = false;
    entryBody.focus();
    try {
      await loadEntries(section, revision);
    } catch {
      if (dialog.open && revision === dialogRevision) entryStatus.textContent = "内容已保存，但列表暂时无法刷新。";
    }
  });

  positionViewPill(false);
  select("chat");
  restoreSavedCover();
})();
