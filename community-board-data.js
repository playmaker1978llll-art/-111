(() => {
  const { run } = window.communityStorage;
  const founder = "founder";
  const publicActor = "local";
  const noticeCategories = {
    community: "社区公告",
    server: "服务器公告",
    nation: "国家总告"
  };
  const postCategories = {
    discussion: "日常交流",
    creation: "作品分享",
    help: "互助问答",
    event: "活动招募"
  };
  const permissions = { forum: "post", announcements: "announce", chat: "chat" };

  function boardURL(view, organizationId, query = {}) {
    const params = new URLSearchParams({ view, ...query });
    if (organizationId != null) params.set("organization", organizationId);
    return "community-board.html?" + params;
  }

  function profileURL(organizationId, about = false) {
    if (organizationId == null) return "index.html";
    const params = new URLSearchParams({ organization: organizationId });
    if (about) params.set("about", "1");
    return "index.html?" + params;
  }

  function defaults() {
    return {
      roles: [
        { id: founder, name: "国王", level: 100 },
        { id: "merit", name: "功臣", level: 70, post: true, announce: true },
        { id: "executor", name: "执行者", level: 40, post: true, announce: false },
        { id: "member", name: "成员", level: 10, post: false, announce: false }
      ],
      members: [{ id: founder, name: "创始人", roleId: founder }],
      territoryMin: "executor",
      entries: []
    };
  }

  function roleOf(state, id) {
    return state.roles.find(role => role.id === id);
  }

  function allowed(state, memberId, permission) {
    if (memberId === founder) return true;
    const member = state.members.find(item => item.id === memberId);
    const role = member && roleOf(state, member.roleId);
    if (!role || permission === "admin") return false;
    if (permission === "chat") return true;
    if (permission === "territory") return role.level >= roleOf(state, state.territoryMin).level;
    return Boolean(role[permission]);
  }

  function previewKey(id) {
    return "anyu:organization-preview:" + id;
  }

  function getPreview(id) {
    return sessionStorage.getItem(previewKey(id)) || null;
  }

  function setPreview(id, memberId) {
    if (memberId) sessionStorage.setItem(previewKey(id), memberId);
    else sessionStorage.removeItem(previewKey(id));
  }

  function workspaceKey(id) {
    return "organization-workspace:" + id;
  }

  function normalizeWorkspace(workspace) {
    const state = workspace ?? defaults();
    // The previous version stored organization entries as an array without IDs.
    for (const [index, entry] of state.entries.entries()) {
      entry.id ??= "legacy-" + entry.created + "-" + index;
    }
    return state;
  }

  async function readWorkspace(id) {
    const state = await run("settings", "readonly", store => store.get(workspaceKey(id)));
    return normalizeWorkspace(state);
  }

  async function changeWorkspace(id, actor, permission, update) {
    const key = workspaceKey(id);
    let next;
    let reason;
    try {
      await run("settings", "readwrite", store => {
        const request = store.get(key);
        request.onsuccess = () => {
          const live = normalizeWorkspace(request.result);
          try {
            if (!allowed(live, actor, permission)) throw new Error("当前身份没有这项权限。");
            update(live, actor);
            store.put(live, key);
            next = live;
          } catch (error) {
            reason = error;
            store.transaction.abort();
          }
        };
        return request;
      });
    } catch (error) {
      throw reason ?? error ?? new Error("保存失败，请重试。");
    }
    return next;
  }

  function readEntries(section, workspace) {
    if (workspace) return Promise.resolve(workspace.entries.filter(entry => entry.panel === section));
    return run("entries", "readonly", store => store.index("section").getAll(section));
  }

  function canWrite(state, actor, section) {
    return state ? allowed(state, actor, permissions[section]) : true;
  }

  function canModerate(state, actor) {
    return state ? allowed(state, actor, "admin") : true;
  }

  function authorName(state, id) {
    if (!state) return "我";
    return state.members.find(member => member.id === id)?.name ?? "组织成员";
  }

  function addEntry(section, organizationId, actor, fields) {
    const entry = { ...fields, author: actor, created: Date.now() };
    if (organizationId == null) {
      return run("entries", "readwrite", store => store.add({ ...entry, section }));
    }
    const id = crypto.randomUUID();
    return changeWorkspace(organizationId, actor, permissions[section], state => {
      state.entries.push({ ...entry, id, panel: section });
    }).then(() => id);
  }

  async function updateEntry(section, organizationId, actor, id, action, update) {
    function apply(entry) {
      if (!entry || (entry.panel ?? entry.section) !== section) throw new Error("这条内容已不可用。");
      if (action === "edit" && (entry.author ?? publicActor) !== actor && actor !== founder) {
        throw new Error("当前身份无法编辑这条内容。");
      }
      update(entry);
    }

    if (organizationId != null) {
      const permission = action === "moderate" ? "admin" : permissions[section];
      await changeWorkspace(organizationId, actor, permission, state => {
        apply(state.entries.find(entry => String(entry.id) === String(id)));
      });
      return;
    }

    let reason;
    try {
      await run("entries", "readwrite", store => {
        const request = store.get(Number(id));
        request.onsuccess = () => {
          try {
            apply(request.result);
            store.put(request.result);
          } catch (error) {
            reason = error;
            store.transaction.abort();
          }
        };
        return request;
      });
    } catch (error) {
      throw reason ?? error ?? new Error("保存失败，请重试。");
    }
  }

  function lookupOrganization(value) {
    if (!/^[1-9][0-9]*$/.test(value ?? "") || !Number.isSafeInteger(Number(value))) return Promise.resolve(null);
    return run("organizations", "readonly", store => store.get(Number(value)));
  }

  window.communityBoards = {
    founder, publicActor, noticeCategories, postCategories, boardURL, profileURL,
    roleOf, allowed, getPreview, setPreview, readWorkspace, changeWorkspace,
    readEntries, canWrite, canModerate, authorName, addEntry, updateEntry, lookupOrganization
  };
})();
