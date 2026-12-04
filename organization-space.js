window.renderOrganizationSpace = function renderOrganizationSpace({ organization, workspace, actor, panel, content, status }) {
  const { founder, roleOf, allowed, setPreview, changeWorkspace } = window.communityBoards;
  let writing = false;

  const shell = document.createElement("div");
  shell.className = "board-space";
  const space = document.createElement("div");
  space.className = "org-space-content";
  shell.append(space);
  content.replaceChildren(shell);
  content = space;

  function element(tag, text = "", options = {}) {
    const node = document.createElement(tag);
    node.textContent = text;
    return Object.assign(node, options);
  }

  function label(text, control) {
    const node = element("label", text);
    node.append(control);
    return node;
  }

  function button(text, type = "submit") {
    return element("button", text, { type, className: "org-space-button" });
  }

  function roleSelect(value, includeFounder = false) {
    const select = element("select", "", { name: "roleId" });
    for (const role of workspace.roles.toSorted((a, b) => b.level - a.level)) {
      if (!includeFounder && role.id === founder) continue;
      select.add(new Option(role.name, role.id));
    }
    if (value) select.value = value;
    return select;
  }

  async function change(permission, update, message) {
    if (writing) return;
    writing = true;
    status.textContent = "";
    const formId = document.activeElement?.form?.id;
    try {
      workspace = await changeWorkspace(organization.id, actor, permission, update);
      render();
      document.getElementById(formId)?.querySelector("[type=submit]")?.focus({ preventScroll: true });
      status.textContent = message;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      writing = false;
    }
  }

  function onSubmit(form, handler) {
    form.addEventListener("submit", event => {
      event.preventDefault();
      handler(new FormData(form));
    });
  }

  function renderMembers() {
    const list = element("ul", "", { className: "org-space-members" });
    for (const member of workspace.members) {
      const row = element("li");
      row.append(element("span", member.name), element("span", roleOf(workspace, member.roleId).name, { className: "org-space-rank" }));
      list.append(row);
    }
    content.append(list);
  }

  function renderTerritory() {
    const required = roleOf(workspace, workspace.territoryMin);
    content.append(element("p", "领地最低等级：" + required.name, { className: "org-space-rule" }));
    if (!allowed(workspace, actor, "territory")) {
      content.append(element("p", "当前成员等级未达到领地使用要求。", { className: "org-space-message" }));
      return;
    }

    const form = element("form", "", { id: "org-space-entry-form", className: "org-space-compose" });
    form.append(
      label("标题", element("input", "", { name: "title", required: true, maxLength: 80 })),
      label("正文", element("textarea", "", { name: "body", required: true, rows: 3, maxLength: 3000 })),
      button("保存记录"),
    );
    onSubmit(form, data => change("territory", (live, author) => {
      const title = data.get("title").trim();
      const body = data.get("body").trim();
      if (!title || !body) throw new Error("请填写标题和正文。");
      live.entries.push({ id: crypto.randomUUID(), panel: "territory", title, body, author, created: Date.now() });
    }, "已保存"));
    content.append(form);

    const entries = workspace.entries.filter(entry => entry.panel === "territory").reverse();
    if (!entries.length) content.append(element("p", "还没有领地记录。", { className: "org-space-message" }));
    for (const entry of entries) {
      const item = element("article", "", { className: "org-space-entry" });
      const author = window.communityBoards.authorName(workspace, entry.author);
      const time = new Date(entry.created);
      item.append(element("h3", entry.title), element("p", entry.body),
        element("time", author + "　" + time.toLocaleString("zh-CN"), { dateTime: time.toISOString() }));
      content.append(item);
    }
  }

  function adminGroup(name, key) {
    const group = element("section", "", { className: "org-space-admin-group" });
    if (key) group.id = key;
    group.append(element("h3", name));
    content.append(group);
    return group;
  }

  function roleForm(role) {
    const form = element("form", "", { className: "org-space-role-form", id: "org-role-" + (role?.id ?? "new") });
    const name = element("input", "", { name: "name", value: role?.name ?? "", required: true, maxLength: 24 });
    form.append(label("等级名称", name));
    if (role?.id === founder) {
      form.append(element("p", "创始人拥有全部权限。", { className: "org-space-hint" }));
    } else {
      form.append(
        label("等级值", element("input", "", { type: "number", name: "level", min: 0, max: 99, required: true, value: role?.level ?? 10 })),
        label("可发内部帖", element("input", "", { type: "checkbox", name: "post", checked: role?.post ?? false })),
        label("可发公告", element("input", "", { type: "checkbox", name: "announce", checked: role?.announce ?? false })),
      );
    }
    form.append(button(role ? "保存等级" : "添加等级"));
    onSubmit(form, data => change("admin", live => {
      const name = data.get("name").trim();
      if (!name) throw new Error("请输入等级名称。");
      if (live.roles.some(item => item.id !== role?.id && item.name === name)) throw new Error("这个等级名称已存在。");
      if (role?.id === founder) {
        roleOf(live, founder).name = name;
        return;
      }
      const level = Number(data.get("level"));
      if (!Number.isInteger(level) || level < 0 || level > 99) throw new Error("等级值应为 0 到 99 的整数。");
      const options = { name, level, post: data.has("post"), announce: data.has("announce") };
      if (role) Object.assign(roleOf(live, role.id), options);
      else live.roles.push({ id: "role-" + crypto.randomUUID(), ...options });
    }, "等级已保存"));
    return form;
  }

  function memberForm(member) {
    const form = element("form", "", { id: "org-member-" + (member?.id ?? "new"), className: "org-space-inline-form" });
    form.append(
      label("成员名称", element("input", "", { name: "name", value: member?.name ?? "", required: true, maxLength: 36 })),
      label("成员等级", roleSelect(member?.roleId ?? "member")),
      button(member ? "保存成员" : "添加成员"),
    );
    onSubmit(form, data => change("admin", live => {
      const name = data.get("name").trim();
      const roleId = data.get("roleId");
      if (!name) throw new Error("请输入成员名称。");
      if (roleId === founder || !roleOf(live, roleId)) throw new Error("请选择成员等级。");
      if (member) Object.assign(live.members.find(item => item.id === member.id), { name, roleId });
      else live.members.push({ id: "member-" + crypto.randomUUID(), name, roleId });
    }, "成员已保存"));
    return form;
  }

  function renderAdmin() {
    if (!allowed(workspace, actor, "admin")) {
      content.append(element("p", "管理后台由创始人使用。", { className: "org-space-message" }));
      return;
    }

    const roles = adminGroup("成员等级与权限", "org-admin-roles");
    roles.append(element("p", "等级值越高，等级越高。", { className: "org-space-hint" }));
    for (const role of workspace.roles.toSorted((a, b) => b.level - a.level)) roles.append(roleForm(role));
    roles.append(roleForm());

    const gate = adminGroup("领地准入", "org-admin-gate");
    const gateForm = element("form", "", { id: "org-territory-gate", className: "org-space-inline-form" });
    gateForm.append(label("最低等级", roleSelect(workspace.territoryMin, true)), button("保存领地权限"));
    onSubmit(gateForm, data => change("admin", live => {
      const roleId = data.get("roleId");
      if (!roleOf(live, roleId)) throw new Error("请选择已有的等级。");
      live.territoryMin = roleId;
    }, "领地准入已保存"));
    gate.append(gateForm);

    const members = adminGroup("成员管理", "org-admin-members");
    members.append(element("p", `创始人 · ${roleOf(workspace, founder).name}`, { className: "org-space-hint" }));
    const otherMembers = workspace.members.filter(member => member.id !== founder);
    for (const member of otherMembers) members.append(memberForm(member));
    members.append(memberForm());
    if (otherMembers.length) {
      const preview = element("form", "", { id: "org-space-preview", className: "org-space-inline-form" });
      const select = element("select", "", { name: "memberId" });
      for (const member of otherMembers) select.add(new Option(member.name, member.id));
      preview.append(label("成员身份预览", select), button("开始预览"));
      onSubmit(preview, data => {
        setPreview(organization.id, data.get("memberId"));
        location.assign(window.communityBoards.profileURL(organization.id));
      });
      members.append(preview);
    }
  }

  function render() {
    content.replaceChildren();
    if (panel === "members") renderMembers();
    else if (panel === "admin") renderAdmin();
    else renderTerritory();
  }

  render();
};
