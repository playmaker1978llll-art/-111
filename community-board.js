(() => {
  const boards = window.communityBoards;
  const { noticeCategories, postCategories, boardURL, profileURL } = boards;
  const dateFormat = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
  const clockFormat = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit" });
  const profileRequests = new WeakMap();
  const photoURLs = new Set();

  function node(tag, text = "", attributes = {}) {
    const element = document.createElement(tag);
    element.textContent = text;
    return Object.assign(element, attributes);
  }

  function anchor(text, href, className = "") {
    return node("a", text, { href, className });
  }

  function action(text, type = "button", className = "board-button") {
    return node("button", text, { type, className });
  }

  function timeOf(when, formatter = dateFormat) {
    return node("time", formatter.format(when), { dateTime: new Date(when).toISOString() });
  }

  function blank(message, link) {
    const box = node("div", "", { className: "board-empty" });
    box.append(node("p", message));
    if (link) box.append(link);
    return box;
  }

  function imageOf(blob, className, alt, loading = "eager") {
    const src = URL.createObjectURL(blob);
    photoURLs.add(src);
    return node("img", "", { src, className, alt, loading, decoding: "async" });
  }

  function clearPhotos() {
    for (const src of photoURLs) URL.revokeObjectURL(src);
    photoURLs.clear();
  }

  function postLabel(key) {
    return postCategories[key] ?? postCategories.discussion;
  }

  function noticeCategory(entry) {
    return Object.hasOwn(noticeCategories, entry.category) ? entry.category : "community";
  }

  function recent(entries) {
    return entries.toSorted((a, b) => b.created - a.created);
  }

  function activity(entry) {
    return entry.replies?.at(-1)?.created ?? entry.created;
  }

  function markers(entry) {
    const group = node("span", "", { className: "board-markers" });
    if (entry.pinned) group.append(node("span", "置顶", { className: "board-marker board-marker-pin" }));
    if (entry.featured) group.append(node("span", "精品", { className: "board-marker" }));
    return group;
  }

  function postCards(entries, organizationId, state) {
    const grid = node("div", "", { className: "board-post-grid" });
    for (const [index, entry] of entries.entries()) {
      const card = node("article", "", { className: "board-card" });
      const link = anchor("", boardURL("thread", organizationId, { post: entry.id }), "board-card-link");
      const copy = node("div", "", { className: "board-card-copy" });
      const kinds = node("div", "", { className: "board-card-kinds" });
      kinds.append(node("span", postLabel(entry.category)), markers(entry));
      copy.append(kinds, node("h3", entry.title), node("p", entry.body, { className: "board-card-excerpt" }));
      const foot = node("div", "", { className: "board-card-foot" });
      foot.append(node("span", boards.authorName(state, entry.author)), node("span", (entry.replies?.length ?? 0) + " 回复"));
      if (entry.image instanceof Blob) {
        link.append(imageOf(entry.image, "board-card-photo", "", index < 4 ? "eager" : "lazy"));
      }
      link.append(copy, foot);
      card.append(link);
      grid.append(card);
    }
    return grid;
  }

  function noticeRow(organizationId, category, entry, showCategory = true) {
    const href = entry
      ? boardURL("notice", organizationId, { category, post: entry.id })
      : boardURL("announcements", organizationId, { category });
    const row = anchor("", href, "board-notice-row");
    if (showCategory) row.append(node("span", noticeCategories[category], { className: "board-notice-kind" }));
    const copy = node("div", "", { className: "board-notice-copy" });
    copy.append(node("span", entry?.title ?? "暂无公告", { className: "board-notice-title" }));
    if (entry?.body) copy.append(node("span", entry.body, { className: "board-notice-excerpt" }));
    row.append(copy);
    if (entry) row.append(timeOf(entry.created));
    const arrow = node("span", "›", { className: "board-chevron" });
    arrow.setAttribute("aria-hidden", "true");
    row.append(arrow);
    return row;
  }

  async function showOverview(record, overview) {
    const id = record.id;
    const request = {};
    profileRequests.set(overview, request);
    for (const link of overview.querySelectorAll("[data-board-view]")) {
      link.href = boardURL(link.dataset.boardView, id);
    }
    overview.querySelector("[data-profile-about]").href = profileURL(id, true);
    const publish = overview.querySelector("[data-board-publish]");
    publish.hidden = true;
    const notices = overview.querySelector("[data-board-notices]");
    const posts = overview.querySelector("[data-board-posts]");
    // A hidden preview is still rebuilt when the same article shows a different organization.
    notices.replaceChildren();
    posts.replaceChildren(blank("正在读取帖子…"));
    try {
      const state = await boards.readWorkspace(id);
      if (profileRequests.get(overview) !== request) return;
      const actor = boards.getPreview(id) ?? boards.founder;
      publish.hidden = !boards.canWrite(state, actor, "forum");
      const [allNotices, allPosts] = await Promise.all([
        boards.readEntries("announcements", state), boards.readEntries("forum", state)
      ]);
      if (profileRequests.get(overview) !== request) return;
      const ordered = recent(allNotices);
      notices.replaceChildren(...Object.keys(noticeCategories).map(category => {
        return noticeRow(id, category, ordered.find(entry => noticeCategory(entry) === category));
      }));
      const top = allPosts.toSorted((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || activity(b) - activity(a));
      const firstPosts = top.slice(0, 8);
      clearPhotos();
      posts.replaceChildren(firstPosts.length
        ? postCards(firstPosts, id, state)
        : blank("组织论坛还没有帖子。", publish.hidden ? null : anchor("发布第一篇帖子", publish.href, "board-text-link")));
    } catch {
      if (profileRequests.get(overview) === request) posts.replaceChildren(blank("暂时无法读取组织内容。"));
    }
  }
  window.showOrganizationBoard = showOverview;

  const page = document.querySelector("#board-page");
  if (!page) return;

  const params = new URLSearchParams(location.search);
  const requestedView = params.get("view") ?? "forum";
  const organizationParam = params.get("organization");
  const requestedPost = params.get("post");
  const titles = {
    chat: "聊天室", forum: "论坛", announcements: "公告",
    thread: "帖子", notice: "公告详情", "write-post": "发布帖子", "write-notice": "发布公告",
    members: "成员", territory: "领地", admin: "管理后台"
  };
  const nav = document.querySelector("#board-nav");
  const crumb = document.querySelector("#board-breadcrumb");
  const title = document.querySelector("#board-title");
  const actions = document.querySelector("#board-actions");
  const context = document.querySelector("#board-context");
  const content = document.querySelector("#board-content");
  const status = document.querySelector("#board-status");
  let organization;
  let workspace;
  let actor = boards.publicActor;

  function localURL(view, query) {
    return boardURL(view, organization?.id, query);
  }

  function sectionName(view) {
    if (view === "forum" && organization) return "组织论坛";
    return titles[view];
  }

  function sectionFor(view) {
    if (view === "thread" || view === "write-post") return "forum";
    if (view === "notice" || view === "write-notice") return "announcements";
    return view;
  }

  function selectedCategory() {
    const key = params.get("category");
    return Object.hasOwn(noticeCategories, key) ? key : "community";
  }

  function setTitle(value) {
    title.textContent = value;
    document.title = value + " · 安域社区";
  }

  function setupNavigation(view) {
    const active = sectionFor(view);
    const views = organization
      ? ["forum", "chat", "announcements", "members", "territory", "admin"]
      : ["forum", "chat", "announcements"];
    for (const name of views) {
      const link = anchor(sectionName(name), localURL(name));
      if (name === active) link.setAttribute("aria-current", "page");
      nav.append(link);
    }

    crumb.append(anchor(organization ? "‹ 返回组织主页" : "‹ 返回社区主页", profileURL(organization?.id)));
    if (view !== active) {
      const destination = active === "announcements" ? { category: selectedCategory() } : {};
      crumb.append(node("span", "/", { className: "board-crumb-divider" }), anchor(sectionName(active), localURL(active, destination)));
    }
    if (workspace && actor !== boards.founder) {
      context.hidden = false;
      context.textContent = "身份预览 · " + boards.authorName(workspace, actor);
      const exit = action("结束预览", "button", "board-button board-secondary");
      exit.addEventListener("click", () => {
        boards.setPreview(organization.id, null);
        location.reload();
      });
      actions.append(exit);
    } else if (organization) {
      context.textContent = organization.name;
      context.hidden = false;
    }
  }

  function createLink(section) {
    if (section === "forum") return anchor("发布帖子", localURL("write-post"), "board-button");
    return anchor("发布公告", localURL("write-notice", { category: selectedCategory() }), "board-button");
  }

  function field(label, input) {
    const wrapper = node("label", label, { className: "board-field" });
    wrapper.append(input);
    return wrapper;
  }

  function selectBox(name, entries, value) {
    const select = node("select", "", { name });
    for (const [id, label] of Object.entries(entries)) select.add(new Option(label, id));
    select.value = value;
    return select;
  }

  function message(error) {
    status.textContent = error instanceof Error ? error.message : "保存失败，请重试。";
  }

  function formAction(form, save) {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('[type="submit"]');
      if (button.disabled) return;
      button.disabled = true;
      status.textContent = "";
      try {
        await save(new FormData(form));
      } catch (error) {
        message(error);
      } finally {
        button.disabled = false;
      }
    });
  }

  async function forum() {
    const entries = await boards.readEntries("forum", workspace);
    const canPost = boards.canWrite(workspace, actor, "forum");
    if (canPost) actions.append(createLink("forum"));

    const toolbar = node("div", "", { className: "board-toolbar" });
    const categories = node("div", "", { className: "board-filters" });
    categories.setAttribute("aria-label", "帖子分类");
    const tools = node("div", "", { className: "board-tools" });
    const search = node("input", "", { type: "search", placeholder: "搜索帖子" });
    search.setAttribute("aria-label", "搜索帖子");
    const sort = selectBox("sort", { active: "最近活跃", latest: "最新发布", replies: "最多回复" }, "active");
    sort.setAttribute("aria-label", "排序");
    tools.append(search, sort);
    toolbar.append(categories, tools);
    const result = node("div");
    content.replaceChildren(toolbar, result);
    let filter = "all";

    function display() {
      const term = search.value.trim().toLocaleLowerCase("zh-CN");
      const filtered = entries.filter(entry => {
        const featured = filter === "featured" && entry.featured;
        const sameCategory = filter === (entry.category ?? "discussion");
        const searchText = [entry.title, entry.body, boards.authorName(workspace, entry.author)].join(" ");
        return (filter === "all" || featured || sameCategory) && searchText.toLocaleLowerCase("zh-CN").includes(term);
      });
      const ordered = filtered.toSorted((a, b) => {
        const pinned = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
        if (pinned) return pinned;
        if (sort.value === "replies") {
          const count = (b.replies?.length ?? 0) - (a.replies?.length ?? 0);
          if (count) return count;
        }
        return sort.value === "latest" ? b.created - a.created : activity(b) - activity(a);
      });
      clearPhotos();
      const hint = entries.length ? "没有符合条件的帖子。" : "这里还没有帖子。";
      result.replaceChildren(ordered.length ? postCards(ordered, organization?.id, workspace)
        : blank(hint, !entries.length && canPost ? createLink("forum") : null));
    }

    for (const [id, label] of Object.entries({ all: "全部", ...postCategories, featured: "精品" })) {
      const button = action(label, "button", "board-filter");
      button.setAttribute("aria-pressed", String(id === filter));
      button.addEventListener("click", () => {
        filter = id;
        for (const child of categories.children) child.setAttribute("aria-pressed", String(child === button));
        display();
      });
      categories.append(button);
    }
    search.addEventListener("input", display);
    sort.addEventListener("change", display);
    display();
  }

  async function announcements() {
    const category = selectedCategory();
    const categories = node("nav", "", { className: "board-filters board-notice-filters" });
    categories.setAttribute("aria-label", "公告分类");
    for (const [id, label] of Object.entries(noticeCategories)) {
      const link = anchor(label, localURL("announcements", { category: id }), "board-filter");
      if (id === category) link.setAttribute("aria-current", "page");
      categories.append(link);
    }
    const canPost = boards.canWrite(workspace, actor, "announcements");
    if (canPost) actions.append(createLink("announcements"));
    const history = recent(await boards.readEntries("announcements", workspace))
      .filter(entry => noticeCategory(entry) === category)
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
    const rows = node("div", "", { className: "board-notice-list" });
    for (const entry of history) rows.append(noticeRow(organization?.id, category, entry, false));
    if (!history.length) rows.append(blank("暂无" + noticeCategories[category] + "。"));
    content.replaceChildren(categories, rows);
  }

  async function chat() {
    const log = node("div", "", { className: "board-chat-log" });
    log.setAttribute("role", "log");
    log.setAttribute("aria-label", "聊天消息");
    const room = node("section", "", { className: "board-chat" });
    room.append(log);
    content.replaceChildren(room);

    let revision = 0;
    async function refresh(forceBottom = false) {
      const request = ++revision;
      const org = organization && await boards.readWorkspace(organization.id);
      const records = await boards.readEntries("chat", org);
      if (request !== revision) return;
      const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
      const latest = records.toSorted((a, b) => a.created - b.created);
      const fragment = document.createDocumentFragment();
      let day;
      for (const entry of latest) {
        const nextDay = dateFormat.format(entry.created);
        if (nextDay !== day) {
          day = nextDay;
          fragment.append(node("p", day, { className: "board-chat-date" }));
        }
        const line = node("article", "", { className: "board-chat-line" });
        const meta = node("p", "", { className: "board-byline" });
        meta.append(node("strong", boards.authorName(org, entry.author)), timeOf(entry.created, clockFormat));
        line.append(meta, node("p", entry.body, { className: "board-chat-message" }));
        fragment.append(line);
      }
      if (!latest.length) fragment.append(blank("还没有消息，先打个招呼吧。"));
      log.replaceChildren(fragment);
      if (nearBottom || forceBottom) log.scrollTop = log.scrollHeight;
    }

    await refresh(true);
    const refreshOnChange = () => refresh().catch(message);
    const channel = typeof BroadcastChannel === "function"
      ? new BroadcastChannel("anyu:chat:" + (organization?.id ?? "public")) : null;
    channel?.addEventListener("message", refreshOnChange);
    window.addEventListener("focus", refreshOnChange);
    window.addEventListener("pageshow", event => { if (event.persisted) refreshOnChange(); });

    if (!boards.canWrite(workspace, actor, "chat")) return;
    const form = node("form", "", { className: "board-chat-compose" });
    const input = node("textarea", "", { name: "body", rows: 2, required: true, maxLength: 3000, placeholder: "输入消息…" });
    input.setAttribute("aria-label", "消息内容");
    form.append(input, action("发送", "submit"));
    room.append(form);
    input.addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      form.requestSubmit();
    });
    formAction(form, async data => {
      const body = data.get("body").trim();
      if (!body) throw new Error("请输入消息内容。");
      await boards.addEntry("chat", organization?.id, actor, { body });
      form.reset();
      input.focus();
      channel?.postMessage("new-message");
      try {
        await refresh(true);
      } catch {
        status.textContent = "消息已发送，刷新页面可查看。";
      }
    });
  }

  async function findEntry(section) {
    const entries = await boards.readEntries(section, workspace);
    const entry = entries.find(item => String(item.id) === requestedPost);
    if (!entry) throw new Error("这条内容在当前浏览器中不可用。");
    return entry;
  }

  function canEdit(section, entry) {
    return boards.canWrite(workspace, actor, section)
      && (actor === boards.founder || (entry.author ?? boards.publicActor) === actor);
  }

  async function compose(section) {
    const isNotice = section === "announcements";
    if (!boards.canWrite(workspace, actor, section)) throw new Error("当前身份没有发布权限。");
    const entry = requestedPost ? await findEntry(section) : null;
    if (entry && !canEdit(section, entry)) throw new Error("当前身份无法编辑这条内容。");
    if (entry) setTitle(isNotice ? "编辑公告" : "编辑帖子");

    const form = node("form", "", { className: "board-compose" });
    const category = isNotice
      ? selectBox("category", noticeCategories, entry ? noticeCategory(entry) : selectedCategory())
      : selectBox("category", postCategories, entry?.category ?? "discussion");
    form.append(
      field("标题", node("input", "", { name: "title", value: entry?.title ?? "", required: true, maxLength: 90 })),
      field("分类", category),
      field("正文", node("textarea", "", { name: "body", rows: 9, value: entry?.body ?? "", required: true, maxLength: 6000 }))
    );
    if (!isNotice) {
      form.append(field("配图（选填，最大 4 MB）", node("input", "", { name: "image", type: "file", accept: "image/png,image/jpeg,image/webp,image/gif,image/avif" })));
      if (entry?.image instanceof Blob) {
        const remove = field("移除现有配图", node("input", "", { name: "removeImage", type: "checkbox" }));
        remove.classList.add("board-check");
        form.append(remove);
      }
    }
    const buttons = node("div", "", { className: "board-actions" });
    const parent = entry ? isNotice ? "notice" : "thread" : section;
    const query = entry ? { post: entry.id } : {};
    if (isNotice) query.category = category.value;
    buttons.append(anchor("取消", localURL(parent, query), "board-button board-secondary"), action(entry ? "保存修改" : "发布", "submit"));
    form.append(buttons);
    content.replaceChildren(form);

    formAction(form, async data => {
      const heading = data.get("title").trim();
      const body = data.get("body").trim();
      if (!heading || !body) throw new Error("请填写标题和正文。");
      const nextCategory = data.get("category");
      const fields = { title: heading, body, category: nextCategory };
      if (!isNotice) {
        const file = data.get("image");
        let cover = data.has("removeImage") ? null : entry?.image ?? null;
        if (file.size) {
          if (file.size > 4 * 1024 * 1024) throw new Error("配图需小于 4 MB。");
          let bitmap;
          try {
            bitmap = await createImageBitmap(file);
          } catch {
            throw new Error("无法读取这张图片，请选择另一张。");
          }
          bitmap.close();
          cover = file;
        }
        fields.image = cover;
      }

      let id = entry?.id;
      if (entry) await boards.updateEntry(section, organization?.id, actor, id, "edit", live => Object.assign(live, fields));
      else id = await boards.addEntry(section, organization?.id, actor, fields);
      location.replace(localURL(isNotice ? "notice" : "thread", isNotice ? { post: id, category: nextCategory } : { post: id }));
    });
  }

  async function detail(section) {
    const isNotice = section === "announcements";
    let entry = await findEntry(section);
    setTitle(entry.title);
    if (canEdit(section, entry)) {
      const query = { post: entry.id };
      if (isNotice) query.category = noticeCategory(entry);
      actions.append(anchor("编辑", localURL(isNotice ? "write-notice" : "write-post", query), "board-button board-secondary"));
    }
    const story = node("article", "", { className: "board-story" });
    const header = node("header", "", { className: "board-byline board-story-meta" });
    const tags = markers(entry);
    header.append(node("span", isNotice ? noticeCategories[noticeCategory(entry)] : postLabel(entry.category), { className: "board-marker" }),
      node("strong", boards.authorName(workspace, entry.author)),
      timeOf(entry.created), tags);
    story.append(header, node("p", entry.body, { className: "board-story-body" }));
    if (entry.image instanceof Blob) story.append(imageOf(entry.image, "board-story-photo", "帖子配图"));
    content.replaceChildren(story);

    if (boards.canModerate(workspace, actor)) {
      const moderation = node("div", "", { className: "board-story-controls" });
      const switches = isNotice ? [["pinned", "置顶", "取消置顶"]] : [["pinned", "置顶", "取消置顶"], ["featured", "设为精品", "取消精品"]];
      const controls = [];
      for (const [key, enable, disable] of switches) {
        const button = action(entry[key] ? disable : enable, "button", "board-button board-secondary");
        controls.push(button);
        button.addEventListener("click", async () => {
          controls.forEach(control => { control.disabled = true; });
          status.textContent = "";
          try {
            let checked;
            await boards.updateEntry(section, organization?.id, actor, entry.id, "moderate", live => {
              live[key] = checked = !live[key];
            });
            entry[key] = checked;
            button.textContent = checked ? disable : enable;
            tags.replaceChildren(...markers(entry).children);
          } catch (error) {
            message(error);
          } finally {
            controls.forEach(control => { control.disabled = false; });
          }
        });
        moderation.append(button);
      }
      story.append(moderation);
    }

    if (isNotice) return;
    const replies = node("section", "", { className: "board-replies" });
    const heading = node("h2", "回复");
    const list = node("div", "", { className: "board-reply-list" });
    replies.append(heading, list);
    content.append(replies);

    function displayReplies() {
      const posts = entry.replies ?? [];
      heading.textContent = "回复 (" + posts.length + ")";
      list.replaceChildren();
      if (!posts.length) list.append(blank("还没有回复。"));
      for (const [index, reply] of posts.entries()) {
        const author = node("strong", boards.authorName(workspace, reply.author));
        const meta = node("div", "", { className: "board-byline" });
        meta.append(author, timeOf(reply.created), node("span", index + 2 + " 楼", { className: "board-floor" }));
        const row = node("article", "", { className: "board-reply" });
        row.append(meta, node("p", reply.body));
        list.append(row);
      }
    }
    displayReplies();

    if (boards.canWrite(workspace, actor, "forum")) {
      const form = node("form", "", { className: "board-reply-compose" });
      const reply = node("textarea", "", { name: "body", rows: 3, required: true, maxLength: 3000 });
      form.append(field("写回复", reply), action("发布回复", "submit"));
      replies.append(form);
      formAction(form, async data => {
        const body = data.get("body").trim();
        if (!body) throw new Error("请输入回复内容。");
        let updated;
        await boards.updateEntry("forum", organization?.id, actor, entry.id, "reply", live => {
          live.replies ??= [];
          live.replies.push({ body, author: actor, created: Date.now() });
          updated = live;
        });
        entry = updated;
        displayReplies();
        form.reset();
        reply.focus();
      });
    } else {
      replies.append(node("p", "当前等级可阅读帖子和回复。", { className: "board-context" }));
    }
  }

  async function start() {
    const recognized = Object.hasOwn(titles, requestedView);
    const view = recognized ? requestedView : "forum";
    if (organizationParam !== null) {
      organization = await boards.lookupOrganization(organizationParam);
      if (!organization?.mine) throw new Error("当前浏览器无法访问这个组织。");
      workspace = await boards.readWorkspace(organization.id);
      actor = boards.getPreview(organization.id) ?? boards.founder;
      const accent = organization.profile?.theme?.accent;
      if (/^#[0-9a-f]{6}$/i.test(accent ?? "")) document.body.style.setProperty("--board-theme", accent);
    }
    setupNavigation(view);
    setTitle(sectionName(view));
    if (!recognized) throw new Error("这个页面不存在。");
    if (view === "forum") await forum();
    else if (view === "announcements") await announcements();
    else if (view === "chat") await chat();
    else if (view === "write-post" || view === "write-notice") await compose(sectionFor(view));
    else if (view === "thread" || view === "notice") await detail(sectionFor(view));
    else if (organization) window.renderOrganizationSpace({ organization, workspace, actor, panel: view, content, status });
    else throw new Error("请先从组织主页进入。");
  }

  if (["forum", "announcements", "thread", "notice"].includes(requestedView)) {
    window.addEventListener("pageshow", event => {
      if (event.persisted) location.reload();
    });
  }

  start().catch(error => {
    if (!crumb.childElementCount) crumb.append(anchor("‹ 返回社区主页", profileURL()));
    message(error);
  }).finally(() => content.removeAttribute("aria-busy"));
})();
