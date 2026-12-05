/* 墨记 · 首页仪表盘
 * 用法（ink notes/首页.md 内唯一一行）：dv.view("ink notes/脚本/首页")
 * 全部共用逻辑来自 ink notes/脚本/moji-core.js。
 */
(async () => {
  if (!window.__MOJI_CORE__ || window.__MOJI_CORE__.VERSION !== 5) {
    try {
      await dv.view("ink notes/脚本/moji-core");
    } catch (err) {
      /* core 缺失时下面会给出提示 */
    }
  }
  const M = window.__MOJI_CORE__;
  if (!M) {
    dv.paragraph("\u26a0\ufe0f \u58a8\u8bb0\uff1a\u627e\u4e0d\u5230 ink notes/\u811a\u672c/moji-core.js\uff0c\u9996\u9875\u65e0\u6cd5\u6e32\u67d3\u3002");
    return;
  }

  const make = M.el;
  const container = dv.container;
  container.classList.add("mj-dashboard");

  const viewStore = window.__MOJI_VIEW_STATE__ || (window.__MOJI_VIEW_STATE__ = { index: {}, home: {} });
  if (!viewStore.home) viewStore.home = {};
  if (!viewStore.index) viewStore.index = {};

  function resolveLeafKey() {
    try {
      const ws = app && app.workspace;
      const leaves = ws && typeof ws.getLeavesOfType === "function" ? ws.getLeavesOfType("markdown") : [];
      const byDom = leaves.find(leaf => leaf && leaf.containerEl && typeof leaf.containerEl.contains === "function" && leaf.containerEl.contains(container));
      if (byDom && byDom.id) return byDom.id;
      const currentPath = dv && typeof dv.current === "function" ? dv.current()?.file?.path : "";
      if (currentPath) {
        const byPath = leaves.filter(leaf => leaf && leaf.view && leaf.view.file && leaf.view.file.path === currentPath);
        if (byPath.length === 1 && byPath[0].id) return byPath[0].id;
      }
      const active = ws && (ws.mostRecentLeaf || ws.activeLeaf);
      if (active && active.id && (!currentPath || !active.view || !active.view.file || active.view.file.path === currentPath)) {
        return active.id;
      }
    } catch (err) {
      /* 隔离测试环境无 workspace 时回退默认槽位 */
    }
    return "default";
  }

  function resetIndexLink(linkNode) {
    linkNode.addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      delete viewStore.index[resolveLeafKey()];
    });
    return linkNode;
  }

  const pages = M.allPages();
  const todayDate = M.date("today");
  const today = M.isoDate(todayDate);
  const monthPrefix = todayDate.toFormat("yyyy-MM");

  const dateSet = new Set(pages.map(M.pageDate));
  const pageSet = new Map();
  pages.forEach(page => {
    const key = M.pageDate(page);
    if (!pageSet.has(key)) pageSet.set(key, page);
  });

  let streak = 0;
  let cursor = todayDate;
  if (!dateSet.has(cursor.toFormat("yyyy-MM-dd"))) cursor = cursor.minus({ days: 1 });
  while (dateSet.has(cursor.toFormat("yyyy-MM-dd"))) {
    streak += 1;
    cursor = cursor.minus({ days: 1 });
  }

  /* ---------- 今日 ---------- */

  const todayPanel = make("section", "mj-today");
  const todayCopy = make("div", "mj-today-copy");
  todayCopy.appendChild(make("div", "mj-kicker", dateSet.has(today) ? "TODAY \u00b7 \u5df2\u8bb0\u5f55" : "TODAY \u00b7 \u7b49\u5f85\u843d\u7b14"));

  const todayHeading = make("h2", "", todayDate.toFormat("M\u6708d\u65e5"));
  todayHeading.dataset.mojiToday = today;
  todayCopy.appendChild(todayHeading);

  const weekdayTail = todayDate.weekday === 7
    ? "\u65e5"
    : ["\u4e00", "\u4e8c", "\u4e09", "\u56db", "\u4e94", "\u516d"][todayDate.weekday - 1];
  todayCopy.appendChild(make("div", "mj-date-line", todayDate.toFormat("yyyy\u5e74 \u00b7 \u661f\u671f") + weekdayTail));

  const todayActions = make("div", "mj-actions");
  const createButton = make("button", "mj-action mj-action-primary", "\u521b\u5efa\u65e5\u8bb0");
  createButton.type = "button";
  createButton.addEventListener("click", async () => {
    createButton.disabled = true;
    createButton.textContent = "\u521b\u5efa\u4e2d\u2026";
    try {
      await M.createDiary();
      M.clearCache();
      M.refresh();
    } catch (error) {
      console.error("Failed to create diary", error);
      createButton.disabled = false;
      createButton.textContent = "\u521b\u5efa\u65e5\u8bb0";
    }
  });
  todayActions.appendChild(createButton);
  todayActions.appendChild(resetIndexLink(M.link("ink notes/\u65e5\u8bb0\u7d22\u5f15", "\u5168\u90e8\u65e5\u8bb0", "mj-action")));
  todayActions.appendChild(resetIndexLink(M.link("ink notes/日记索引", "批量整理", "mj-action")));

  const todayNote = pageSet.get(today);
  if (todayNote) {
    const meta = make("div", "mj-today-meta");
    meta.appendChild(make("span", "mj-chip", M.categoryLabel(todayNote.category) || M.HOLE));
    meta.appendChild(make("span", "mj-chip", M.display(todayNote.mood, "\u5fc3\u60c5\u672a\u8bb0\u5f55")));
    if (todayNote.weather) meta.appendChild(make("span", "mj-chip", M.display(todayNote.weather)));
    todayCopy.appendChild(meta);
  }

  todayPanel.appendChild(todayCopy);
  todayPanel.appendChild(todayActions);
  container.appendChild(todayPanel);

  /* ---------- 统计 ---------- */

  const stats = make("section", "mj-stats");
  [
    [String(pages.length), "\u7d2f\u8ba1\u7bc7\u6570"],
    [String(pages.filter(page => M.pageDate(page).startsWith(monthPrefix)).length), "\u672c\u6708\u8bb0\u5f55"],
    [String(streak), "\u8fde\u7eed\u5929\u6570"]
  ].forEach(([value, label]) => {
    const cell = make("div", "mj-stat");
    cell.appendChild(make("strong", "", value));
    cell.appendChild(make("span", "", label));
    stats.appendChild(cell);
  });
  container.appendChild(stats);

  /* ---------- 最近日记 ---------- */

  const index = make("section", "mj-section mj-index-page mj-home-index");
  const indexHead = make("div", "mj-section-head");
  indexHead.appendChild(make("h2", "", "\u65e5\u8bb0\u7d22\u5f15"));
  index.appendChild(indexHead);

  if (pages.length) {
    let currentMonth = "";
    for (const page of pages.slice(0, 10)) {
      const day = M.date(M.pageDate(page));
      if (!day) continue;

      const month = M.chineseMonth(day);
      if (month !== currentMonth) {
        currentMonth = month;
        index.appendChild(make("div", "mj-index-month", month));
      }

      const file = app.vault.getAbstractFileByPath(page.file.path);
      let raw = "";
      let summary = "";
      if (file) {
        try {
          raw = await app.vault.cachedRead(file);
          summary = M.excerpt(raw);
        } catch (err) {
          summary = "";
        }
      }

      const row = make("div", "mj-index-entry");
      const dateBlock = make("div", "mj-index-date");
      dateBlock.appendChild(make("strong", "", day.toFormat("dd")));
      dateBlock.appendChild(make("span", "mj-index-time", M.formatTime(page.time)));
      dateBlock.appendChild(make("span", "mj-index-weekday", M.weekdayShort(day)));

      const copy = make("div", "mj-index-copy");
      copy.appendChild(M.link(page.file.path, summary || M.categoryLabel(page.category) || M.HOLE, "mj-index-link"));
      const meta = make("div", "mj-index-meta");
      meta.appendChild(make("span", "", M.categoryLabel(page.category) || M.HOLE));
      if (page.mood) meta.appendChild(make("span", "", String(page.mood)));
      if (page.weather) meta.appendChild(make("span", "", String(page.weather)));
      copy.appendChild(meta);

      row.appendChild(dateBlock);
      row.appendChild(copy);

      const imagePath = M.firstImage(raw);
      const imageFile = imagePath ? M.resolveImage(imagePath) : null;
      if (imageFile) {
        const thumbnail = make("img", "mj-index-thumb");
        thumbnail.src = app.vault.getResourcePath(imageFile);
        thumbnail.alt = "";
        row.classList.add("has-thumb");
        row.appendChild(thumbnail);
      }

      row.title = "\u53f3\u952e\uff1a\u79fb\u52a8\u5206\u7c7b\u6216\u5220\u9664";
      row.addEventListener("contextmenu", event => M.showPageMenu(event, page, M.categories(pages)));
      index.appendChild(row);
    }

    if (pages.length > 10) {
      const more = make("div", "mj-section-foot");
      more.appendChild(resetIndexLink(M.link("ink notes/\u65e5\u8bb0\u7d22\u5f15", "\u67e5\u770b\u5168\u90e8 " + pages.length + " \u7bc7", "mj-action")));
      index.appendChild(more);
    }
  } else {
    index.appendChild(make("div", "mj-empty", "\u7b2c\u4e00\u7bc7\u65e5\u8bb0\u4f1a\u663e\u793a\u5728\u8fd9\u91cc\u3002"));
  }
  container.appendChild(index);

  /* ---------- \u5206\u7c7b\u7ba1\u7406 ---------- */

  const categorySection = make("section", "mj-section mj-categories");
  const categoryHead = make("div", "mj-section-head");
  categoryHead.appendChild(make("h2", "", "\u5206\u7c7b\u7ba1\u7406"));
  categoryHead.appendChild(make("span", "mj-section-hint", "\u5c42\u7ea7\u7528 \u201c/\u201d \u5206\u9694\uff0c\u6700\u591a " + M.LEVEL_MAX + " \u7ea7"));
  categorySection.appendChild(categoryHead);

  const categoryManager = make("div", "mj-category-manager");
  const categorySearch = make("input", "mj-category-input mj-category-search");
  categorySearch.type = "search";
  categorySearch.placeholder = "搜索全部分类（名称或完整路径）";
  categorySearch.setAttribute("aria-label", "搜索全部分类");
  categorySearch.addEventListener("input", () => {
    editingCategory = null;
    categoryError = "";
    renderCategoryManager();
  });
  categorySection.appendChild(categorySearch);
  let homeStateKey = resolveLeafKey();
  function saveHomeState() {
    const liveKey = resolveLeafKey();
    if (liveKey !== "default") homeStateKey = liveKey;
    if (!browse) delete viewStore.home[homeStateKey];
    else viewStore.home[homeStateKey] = { browse };
  }
  function resolveSavedBrowse(name) {
    const map = M.categoryNodeMap(pages);
    let current = M.canonicalName(name);
    while (current) {
      if (map.has(current)) return current;
      current = M.parentOf(current);
    }
    return "";
  }

  let browse = resolveSavedBrowse(viewStore.home[homeStateKey] && viewStore.home[homeStateKey].browse); /* \u5f53\u524d\u6240\u5728\u5c42\u7ea7\uff0c\u7a7a\u4e32\u8868\u793a\u9876\u5c42 */
  let editingCategory = null;  /* \u6b63\u5728\u6539\u540d\u7684\u5206\u7c7b\u5b8c\u6574\u8def\u5f84 */
  let focusNew = false;        /* \u6e32\u67d3\u540e\u628a\u5149\u6807\u653e\u5230\u65b0\u5efa\u8f93\u5165\u6846 */
  let categoryError = "";
  let categoryBusy = false;
  saveHomeState();
  categoryManager.addEventListener("click", event => {
    if (event.target && typeof event.target.closest === "function" && event.target.closest("a.internal-link")) {
      saveHomeState();
    }
  });

  async function runCategoryAction(task, onSuccess) {
    if (categoryBusy) return;
    categoryBusy = true;
    categorySection.setAttribute("aria-busy", "true");
    const controls = Array.from(categorySection.querySelectorAll("button, input"))
      .map(control => [control, control.disabled]);
    controls.forEach(([control]) => { control.disabled = true; });
    categoryError = "";
    categoryManager.querySelector(".mj-category-error")?.remove();
    try {
      const result = await task();
      if (result && result.ok === false) throw new Error(result.error || "分类保存失败");
      if (result !== false && onSuccess) onSuccess(result);
    } catch (error) {
      categoryError = error && error.message ? error.message : "分类保存失败，请重试";
      const message = make("div", "mj-category-error", categoryError);
      message.setAttribute("role", "alert");
      categoryManager.appendChild(message);
    } finally {
      controls.forEach(([control, disabled]) => { control.disabled = disabled; });
      categorySection.removeAttribute("aria-busy");
      categoryBusy = false;
    }
  }

  function categoryInput(value, placeholder, limit) {
    const input = make("input", "mj-category-input");
    input.type = "text";
    input.maxLength = limit || M.NAME_MAX;
    if (value !== undefined && value !== null) input.value = value;
    if (placeholder) input.placeholder = placeholder;
    return input;
  }

  /* \u6362\u5c42\uff1a\u8bbe\u7f6e\u5f53\u524d\u5c42\u7ea7\u5e76\u91cd\u6e32\u67d3 */
  function goTo(path, options) {
    categorySearch.value = "";
    browse = path || "";
    editingCategory = (options && options.edit) || null;
    focusNew = !!(options && options.focusNew);
    categoryError = "";
    saveHomeState();
    renderCategoryManager();
  }

  function renderEditRow(category, node, list) {
    const item = make("div", "mj-category-manage-item is-editing");
    const form = make("form", "mj-category-edit-form");
    const input = categoryInput(node.leaf, "\u672c\u7ea7\u540d\u79f0\uff0c\u6216\u5b8c\u6574\u8def\u5f84", M.NAME_MAX * M.LEVEL_MAX + M.LEVEL_MAX - 1);
    input.setAttribute("aria-label", "\u65b0\u7684\u5206\u7c7b\u540d\u79f0");
    const save = make("button", "mj-small-action", "\u4fdd\u5b58");
    save.type = "submit";
    const cancel = make("button", "mj-small-action", "\u53d6\u6d88");
    cancel.type = "button";
    cancel.addEventListener("click", () => goTo(browse));
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const raw = input.value.trim();
      const target = raw.indexOf(M.SEP) >= 0 ? raw : M.joinPath([M.parentOf(category), raw]);
      await runCategoryAction(() => M.renameCategory(category, target, M.allPages()), () => {
        /* 改名当前层时跟随新路径；改名子分类则留在本层。 */
        goTo(category === browse ? M.canonicalName(target) : browse);
      });
    });
    form.append(input, save, cancel);
    item.appendChild(form);
    list.appendChild(item);
    window.setTimeout(() => input.focus(), 0);
  }

  function renderCategoryManager() {
    categoryManager.replaceChildren();
    const map = M.categoryNodeMap(M.allPages());
    const query = M.categorySearchKey(categorySearch.value);
    const up = browse ? M.parentOf(browse) : "";
    const self = browse ? map.get(browse) : null;

    /* \u9876\u90e8\uff1a\u8fd4\u56de\u4e0a\u4e00\u5c42 + \u5f53\u524d\u4f4d\u7f6e + \u5f53\u524d\u8fd9\u4e00\u5c42\u81ea\u5df1\u7684\u64cd\u4f5c */
    const bar = make("div", "mj-category-bar");
    if (browse) {
      const back = make("button", "mj-small-action mj-category-back", "\u2039 " + (up ? M.leafOf(up) : "\u9876\u5c42"));
      back.type = "button";
      back.title = "\u8fd4\u56de\u4e0a\u4e00\u5c42";
      back.addEventListener("click", () => goTo(up));
      bar.appendChild(back);
    }
    const crumbText = make("nav", "mj-category-crumb-text");
    crumbText.setAttribute("aria-label", "分类路径");
    const segments = browse ? browse.split(M.SEP) : [];
    ["全部分类", ...segments].forEach((part, i) => {
      if (i) crumbText.appendChild(make("span", "", " / "));
      const step = make("button", "mj-category-path-step", part);
      step.type = "button";
      if (i === segments.length) step.setAttribute("aria-current", "location");
      step.addEventListener("click", () => goTo(segments.slice(0, i).join(M.SEP)));
      crumbText.appendChild(step);
    });
    crumbText.title = browse || "\u5168\u90e8\u5206\u7c7b";
    bar.appendChild(crumbText);

    if (self) {
      const selfCount = make("span", "mj-category-bar-count", self.total + " 篇");
      selfCount.title = "\u672c\u7ea7 " + self.own + " \u7bc7\uff0c\u542b\u5b50\u5206\u7c7b\u5171 " + self.total + " \u7bc7";
      bar.appendChild(selfCount);
      const renameSelf = make("button", "mj-small-action", "\u6539\u540d");
      renameSelf.type = "button";
      renameSelf.title = "\u6539\u300c" + self.label + "\u300d\u7684\u540d\u79f0";
      renameSelf.addEventListener("click", () => goTo(browse, { edit: browse }));
      const removeSelf = make("button", "mj-small-action is-danger", "\u5220\u9664");
      removeSelf.type = "button";
      removeSelf.title = "\u5220\u9664\u300c" + self.label + "\u300d\u53ca\u5176\u5168\u90e8\u5b50\u5206\u7c7b";
      removeSelf.addEventListener("click", () => runCategoryAction(
        () => M.removeCategory(browse, M.allPages()), () => goTo(up)
      ));
      bar.append(renameSelf, removeSelf);
    }
    categoryManager.appendChild(bar);

    /* \u53ea\u5217\u5f53\u524d\u8fd9\u4e00\u5c42\u7684\u76f4\u63a5\u5b50\u5206\u7c7b */
    const list = make("div", "mj-category-manage-list");
    const kids = [];
    map.forEach(node => {
      if (query ? M.categorySearchKey(node.name).includes(query) : (node.parent || "") === browse) kids.push(node);
    });
    kids.sort((a, b) => (a.name === M.HOLE ? 1 : 0) - (b.name === M.HOLE ? 1 : 0));

    if (query) list.appendChild(make("div", "mj-category-empty", kids.length ? "找到 " + kids.length + " 个分类" : "没有匹配的分类，试试其他关键词。"));
    if (!kids.length && !query) {
      list.appendChild(make("div", "mj-category-empty", browse ? "\u672c\u7ea7\u6682\u65e0\u5b50\u5206\u7c7b" : "\u8fd8\u6ca1\u6709\u5206\u7c7b"));
    }

    kids.forEach(node => {
      const category = node.name;
      if (category === editingCategory) {
        renderEditRow(category, node, list);
        return;
      }

      const item = make("div", "mj-category-manage-item");
      const link = M.link(M.hubLink(category), query ? M.categoryLabel(category) : node.leaf, "mj-category-manage-name");
      link.title = category;
      item.appendChild(link);

      if (node.children.length) {
        const enter = make("button", "mj-category-enter", "\u203a");
        enter.type = "button";
        enter.title = "\u8fdb\u5165\u300c" + node.label + "\u300d\uff0c\u770b\u5b83\u7684\u5b50\u5206\u7c7b";
        enter.addEventListener("click", () => goTo(category));
        item.appendChild(enter);
      }

      const count = make("span", "mj-category-manage-count", node.total + " 篇");
      count.title = "\u672c\u7ea7 " + node.own + " \u7bc7\uff0c\u542b\u5b50\u5206\u7c7b\u5171 " + node.total + " \u7bc7";
      item.appendChild(count);

      if (category !== M.HOLE) {
        const actions = make("div", "mj-category-manage-actions");
        const addChild = make("button", "mj-small-action", "\u5b50\u7c7b");
        addChild.type = "button";
        addChild.title = "\u8fdb\u5165\u300c" + node.label + "\u300d\u5e76\u65b0\u5efa\u5b50\u5206\u7c7b";
        if (M.depthOf(category) >= M.LEVEL_MAX) {
          addChild.disabled = true;
          addChild.title = "已达到 " + M.LEVEL_MAX + " 级上限";
        }
        addChild.addEventListener("click", () => goTo(category, { focusNew: true }));
        const rename = make("button", "mj-small-action", "\u6539\u540d");
        rename.type = "button";
        rename.title = "\u6539\u300c" + node.label + "\u300d\u7684\u540d\u5b57";
        rename.addEventListener("click", () => goTo(M.parentOf(category), { edit: category }));
        const remove = make("button", "mj-small-action is-danger", "\u5220\u9664");
        remove.type = "button";
        remove.title = "\u5220\u9664\u300c" + node.label + "\u300d\u53ca\u5176\u5168\u90e8\u5b50\u5206\u7c7b";
        remove.addEventListener("click", () => runCategoryAction(
          () => M.removeCategory(category, M.allPages()), () => goTo(browse)
        ));
        actions.append(addChild, rename, remove);
        item.appendChild(actions);
      }
      list.appendChild(item);
    });

    categoryManager.appendChild(list);

    if (categoryError) categoryManager.appendChild(make("div", "mj-category-error", categoryError));

    if (query) return;
    if (browse && M.depthOf(browse) >= M.LEVEL_MAX) {
      categoryManager.appendChild(make("div", "mj-category-empty", "已达到 " + M.LEVEL_MAX + " 级上限，不能继续新建子分类。"));
      return;
    }

    const addForm = make("form", "mj-category-add");
    const input = categoryInput(
      "",
      browse ? "\u5728\u300c" + M.leafOf(browse) + "\u300d\u4e0b\u65b0\u5efa\u5206\u7c7b" : "\u65b0\u5206\u7c7b\u540d\u79f0\uff08\u53ef\u7528 \u7236/\u5b50 \u5efa\u591a\u7ea7\uff09",
      M.NAME_MAX * M.LEVEL_MAX + M.LEVEL_MAX - 1
    );
    const add = make("button", "mj-action", "\u6dfb\u52a0");
    add.type = "submit";
    addForm.append(input, add);
    addForm.addEventListener("submit", async event => {
      event.preventDefault();
      await runCategoryAction(
        () => M.addCategory(input.value, M.allPages(), browse || undefined), () => goTo(browse)
      );
    });
    categoryManager.appendChild(addForm);

    if (focusNew) {
      focusNew = false;
      window.setTimeout(() => input.focus(), 0);
    }
  }

  renderCategoryManager();
  /* 旧版分类页安全升级到有边界标记的生成区，保留用户正文与其他属性。 */
  M.categories(pages).forEach(name => {
    const task = M.ensureHub(name);
    if (task && typeof task.catch === "function") task.catch(error => {
      console.error("墨记：分类页更新失败", error);
    });
  });
  categorySection.appendChild(categoryManager);
  container.appendChild(categorySection);
})();
