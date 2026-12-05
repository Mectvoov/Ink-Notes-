/* 墨记 · 全部日记索引
 * 用法（ink notes/日记索引.md 内唯一一行）：dv.view("ink notes/脚本/索引")
 * 共用逻辑来自 ink notes/脚本/moji-core.js；摘要按 mtime 缓存，滚动分页渲染。
 * 顶部逐级浏览分类，支持路径返回与全局分类搜索。
 */
(async () => {
  if (!window.__MOJI_CORE__ || window.__MOJI_CORE__.VERSION !== 10) {
    try {
      await dv.view("ink notes/脚本/moji-core");
    } catch (err) {
      /* core 缺失时下面会给出提示 */
    }
  }
  const M = window.__MOJI_CORE__;
  if (!M) {
    dv.paragraph("\u26a0\ufe0f \u58a8\u8bb0\uff1a\u627e\u4e0d\u5230 ink notes/\u811a\u672c/moji-core.js\uff0c\u7d22\u5f15\u9875\u65e0\u6cd5\u6e32\u67d3\u3002");
    return;
  }

  const make = M.el;
  const container = dv.container;
  container.classList.add("mj-index-page");

  const pages = M.allPages();
  const categoryList = M.categories(pages);
  const categoryNodes = M.flattenTree(M.categoryTree(pages));
  const categoryMap = new Map(categoryNodes.map(node => [node.name, node]));
  const BATCH = 40;
  const ALL = "\u5168\u90e8";

  if (!pages.length) {
    container.appendChild(make("div", "mj-index-empty", "\u8fd8\u6ca1\u6709\u65e5\u8bb0"));
    return;
  }

  /* ---------- 逐篇构建行（只建一次，筛选时复用） ---------- */

  const entries = [];
  const counts = new Map();

  for (const page of pages) {
    const day = M.date(M.pageDate(page));
    if (!day) continue;

    const category = M.canonicalName(page.category) || M.HOLE;
    counts.set(category, (counts.get(category) || 0) + 1);

    const file = app.vault.getAbstractFileByPath(page.file.path);
    let raw = "";
    let summary = "";
    if (file) {
      try {
        raw = await app.vault.cachedRead(file);
      } catch (err) {
        raw = "";
      }
      summary = await M.cachedExcerpt(file);
    }

    const row = make("div", "mj-index-entry");
    row.dataset.category = category;
    const selectionLabel = make("label", "mj-entry-select");
    selectionLabel.hidden = true;
    const checkbox = make("input", "mj-entry-checkbox");
    checkbox.type = "checkbox";
    checkbox.setAttribute("aria-label", "选择日记：" + (page.file.name || page.file.path));
    checkbox.addEventListener("change", () => {
      if (bulkBusy) return;
      if (checkbox.checked) selected.add(page.file.path);
      else selected.delete(page.file.path);
      clearPreview();
      updateBulk();
    });
    selectionLabel.appendChild(checkbox);
    row.appendChild(selectionLabel);

    const dateBlock = make("div", "mj-index-date");
    dateBlock.appendChild(make("strong", "", day.toFormat("dd")));
    dateBlock.appendChild(make("span", "mj-index-time", M.formatTime(page.time)));
    dateBlock.appendChild(make("span", "mj-index-weekday", M.weekdayShort(day)));

    const copy = make("div", "mj-index-copy");
    copy.appendChild(M.link(page.file.path, summary || M.categoryLabel(category), "mj-index-link"));

    const meta = make("div", "mj-index-meta");
    meta.appendChild(make("span", "", M.categoryLabel(category)));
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
    row.addEventListener("contextmenu", event => {
      if (bulkMode) { event.preventDefault(); return; }
      M.showPageMenu(event, page, categoryList);
    });

    entries.push({ row, month: M.chineseMonth(day), category, page, checkbox, selectionLabel });
  }

  /* ---------- 分类查看条 ---------- */

  const filterBar = make("div", "mj-index-filter");
  const filterTop = make("div", "mj-filter-top");
  const filterHead = make("div", "mj-filter-head");
  filterHead.appendChild(make("span", "mj-filter-label", "\u5206\u7c7b\u67e5\u770b"));
  const filterStatus = make("span", "mj-filter-status");
  filterStatus.setAttribute("role", "status");
  filterHead.appendChild(filterStatus);

  const searchRow = make("div", "mj-filter-search-row");
  const categorySearch = make("input", "mj-filter-search");
  categorySearch.type = "search";
  categorySearch.placeholder = "搜索分类或路径";
  categorySearch.setAttribute("aria-label", "搜索全部分类");
  const clearSearch = make("button", "mj-small-action mj-filter-clear", "清除");
  clearSearch.type = "button";
  clearSearch.setAttribute("aria-label", "清除搜索");
  clearSearch.hidden = true;
  searchRow.append(categorySearch, clearSearch);
  filterTop.append(filterHead, searchRow);
  filterBar.appendChild(filterTop);

  const filterNav = make("div", "mj-filter-nav");
  filterNav.hidden = true;
  const navTrail = make("div", "mj-filter-nav-trail");
  const backButton = make("button", "mj-small-action mj-filter-back", "");
  backButton.type = "button";
  const pathRow = make("nav", "mj-filter-path");
  pathRow.setAttribute("aria-label", "当前分类路径");
  navTrail.append(backButton, pathRow);
  const navActions = make("div", "mj-filter-nav-actions");
  filterNav.append(navTrail, navActions);
  filterBar.appendChild(filterNav);

  const chipRow = make("div", "mj-filter-chips");
  filterBar.appendChild(chipRow);

  const listRegion = make("div", "mj-index-list");
  const footRegion = make("div", "mj-index-foot");
  const bulkTools = make("section", "mj-bulk-tools");
  bulkTools.setAttribute("aria-label", "日记批量归类");
  const bulkHead = make("div", "mj-bulk-controls");
  const toggleBulk = make("button", "mj-action mj-bulk-toggle", "批量归类");
  toggleBulk.type = "button";
  const undoButton = make("button", "mj-small-action mj-category-undo", "撤销上次归类");
  undoButton.type = "button";
  bulkHead.append(toggleBulk, undoButton);
  const bulkPanel = make("div", "mj-bulk-panel");
  bulkPanel.hidden = true;
  const selectionStatus = make("div", "mj-bulk-selection-status");
  selectionStatus.setAttribute("role", "status");
  const controls = make("div", "mj-bulk-controls");
  const selectVisible = make("button", "mj-small-action mj-bulk-select-visible", "选择当前筛选的全部");
  const clearSelection = make("button", "mj-small-action mj-bulk-clear", "清空选择");
  const target = make("div", "mj-bulk-target");
  target.setAttribute("role", "group");
  target.setAttribute("aria-label", "批量归类目标");
  const targetSummary = make("div", "mj-bulk-target-summary");
  targetSummary.setAttribute("role", "status");
  const previewButton = make("button", "mj-action mj-bulk-preview-button", "预览移动");
  [selectVisible, clearSelection, previewButton].forEach(button => { button.type = "button"; });
  controls.append(selectVisible, clearSelection, target, targetSummary, previewButton);
  bulkPanel.append(selectionStatus, controls);
  const previewRegion = make("div", "mj-bulk-preview");
  previewRegion.hidden = true;
  const bulkStatus = make("div", "mj-bulk-status");
  bulkStatus.setAttribute("role", "status");
  bulkTools.append(bulkHead, bulkPanel, previewRegion, bulkStatus);
  container.appendChild(filterBar);
  container.appendChild(bulkTools);
  container.appendChild(listRegion);
  container.appendChild(footRegion);

  const viewStore = window.__MOJI_VIEW_STATE__ || (window.__MOJI_VIEW_STATE__ = { index: {}, home: {} });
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

  let stateKey = resolveLeafKey();
  let activeCategory = null;
  let ownOnly = false;
  let searchOpen = false;
  let shown = 0;
  let moreButton = null;
  let lastMonth = "";
  let bulkMode = false;
  let bulkBusy = false;
  let targetCategory = "";
  let preview = null;
  const selected = new Set();

  function saveViewState() {
    const liveKey = resolveLeafKey();
    if (liveKey !== "default") stateKey = liveKey;
    if (!activeCategory && shown <= BATCH) {
      delete viewStore.index[stateKey];
      return;
    }
    viewStore.index[stateKey] = {
      category: activeCategory,
      ownOnly,
      shown: Math.max(BATCH, shown)
    };
  }

  function resolveSavedCategory(name) {
    let current = M.canonicalName(name);
    while (current) {
      if (categoryMap.has(current)) return current;
      current = M.parentOf(current);
    }
    return null;
  }

  /* 每个下拉框只列当前父级的直属子类；选中父级本身即为有效目标。 */
  function renderTargetPicker(path, focusDepth) {
    const parts = M.splitPath(path);
    target.replaceChildren();
    targetCategory = "";
    let parent = "";
    for (let depth = 0; depth < M.LEVEL_MAX; depth += 1) {
      const siblings = categoryNodes.filter(node => (node.parent || "") === parent);
      if (!siblings.length) break;
      const select = make("select", "mj-category-input mj-bulk-target-level");
      select.dataset.depth = String(depth);
      select.setAttribute("aria-label", "第 " + (depth + 1) + " 级目标分类");
      const placeholder = make("option", "", parent ? "不选子分类，归入「" + M.leafOf(parent) + "」" : "选择一级分类");
      placeholder.value = "";
      select.appendChild(placeholder);
      siblings.forEach(node => {
        const option = make("option", "", node.leaf + (node.children.length ? "（含子分类）" : ""));
        option.value = node.name;
        select.appendChild(option);
      });
      const ancestor = parent;
      select.addEventListener("change", () => {
        if (bulkBusy) return;
        renderTargetPicker(select.value || ancestor, depth);
        clearPreview();
        updateBulk();
      });
      target.appendChild(select);
      const candidate = parts[depth] ? M.joinPath([parent, parts[depth]]) : "";
      if (!siblings.some(node => node.name === candidate)) break;
      select.value = candidate;
      targetCategory = candidate;
      parent = candidate;
    }
    target.dataset.category = targetCategory;
    targetSummary.textContent = targetCategory
      ? "目标：" + M.categoryLabel(targetCategory) + "（不选下级即可归入当前分类）"
      : "逐级选择目标分类，可停在任意一级。";
    if (focusDepth !== undefined) target.querySelectorAll("select")[focusDepth]?.focus();
  }

  function clearPreview() {
    preview = null;
    previewRegion.replaceChildren();
    previewRegion.hidden = true;
  }

  function updateBulk() {
    bulkPanel.hidden = !bulkMode;
    toggleBulk.textContent = bulkMode ? "完成整理" : "批量归类";
    toggleBulk.setAttribute("aria-expanded", String(bulkMode));
    const pool = visibleEntries();
    selectionStatus.textContent = "已选 " + selected.size + " 篇（当前筛选下 "
      + pool.filter(entry => selected.has(entry.page.file.path)).length + " 篇）";
    entries.forEach(entry => {
      entry.selectionLabel.hidden = !bulkMode;
      entry.checkbox.checked = selected.has(entry.page.file.path);
      entry.checkbox.disabled = bulkBusy;
      entry.row.classList.toggle("is-batch", bulkMode);
      entry.row.classList.toggle("is-selected", selected.has(entry.page.file.path));
    });
    bulkTools.querySelectorAll("button, select").forEach(control => { control.disabled = bulkBusy; });
    filterBar.querySelectorAll("button, input").forEach(control => { control.disabled = bulkBusy; });
    filterBar.querySelectorAll("a.mj-filter-hub-link").forEach(link => {
      link.classList.toggle("is-disabled", bulkBusy);
      link.setAttribute("aria-disabled", String(bulkBusy));
    });
    if (moreButton) moreButton.disabled = bulkBusy;
    selectVisible.disabled = bulkBusy || !pool.length;
    clearSelection.disabled = bulkBusy || !selected.size;
    previewButton.disabled = bulkBusy || !selected.size || !targetCategory;
    const undo = M.categoryUndoInfo();
    undoButton.disabled = bulkBusy || !undo.available;
    undoButton.textContent = undo.available ? "撤销上次归类（" + undo.count + " 篇）" : "撤销上次归类";
    undoButton.title = undo.available ? "撤销归入「" + M.categoryLabel(undo.target) + "」的操作，仅恢复分类字段" : "暂无可撤销的归类操作";
  }

  async function runBulk(task) {
    if (bulkBusy) return;
    bulkBusy = true;
    bulkStatus.textContent = "保存中…";
    bulkStatus.classList.remove("is-error");
    bulkTools.setAttribute("aria-busy", "true");
    updateBulk();
    try { await task(); }
    catch (error) {
      bulkStatus.textContent = error.message || "分类保存失败，请重试";
      bulkStatus.classList.add("is-error");
    } finally {
      bulkBusy = false;
      bulkTools.removeAttribute("aria-busy");
      updateBulk();
    }
  }

  toggleBulk.addEventListener("click", () => {
    if (bulkBusy) return;
    bulkMode = !bulkMode;
    if (!bulkMode) selected.clear();
    clearPreview();
    updateBulk();
  });
  selectVisible.addEventListener("click", () => {
    visibleEntries().forEach(entry => selected.add(entry.page.file.path));
    clearPreview(); updateBulk();
  });
  clearSelection.addEventListener("click", () => { selected.clear(); clearPreview(); updateBulk(); });
  previewButton.addEventListener("click", () => {
    if (bulkBusy || !targetCategory || !selected.size) return;
    clearPreview();
    const snapshot = { pages: entries.filter(entry => selected.has(entry.page.file.path)).map(entry => entry.page), target: targetCategory };
    preview = snapshot;
    previewRegion.hidden = false;
    previewRegion.appendChild(make("strong", "", "将 " + snapshot.pages.length + " 篇日记归入「" + M.categoryLabel(snapshot.target) + "」"));
    const list = make("ul", "mj-bulk-preview-list");
    snapshot.pages.slice(0, 6).forEach(page => list.appendChild(make("li", "", (page.file.name || page.file.path) + " · " + M.categoryLabel(page.category || M.HOLE))));
    previewRegion.appendChild(list);
    if (snapshot.pages.length > 6) previewRegion.appendChild(make("p", "", "另有 " + (snapshot.pages.length - 6) + " 篇。只修改分类字段，不移动或删除日记文件。"));
    const confirm = make("button", "mj-action mj-action-primary mj-bulk-confirm", "确认移动");
    const cancel = make("button", "mj-small-action", "取消");
    confirm.type = cancel.type = "button";
    confirm.addEventListener("click", () => {
      if (preview !== snapshot || bulkBusy) return;
      runBulk(async () => {
        const result = await M.batchSetCategory(snapshot.pages, snapshot.target);
        selected.clear(); clearPreview();
        bulkStatus.textContent = result.changed ? "已更新 " + result.changed + " 篇，可撤销上次归类。" : "所选日记已在目标分类，无需更改。";
      });
    });
    cancel.addEventListener("click", clearPreview);
    previewRegion.append(confirm, cancel);
    confirm.focus();
  });
  undoButton.addEventListener("click", () => {
    const undo = M.categoryUndoInfo();
    if (bulkBusy || !undo.available || !window.confirm("撤销上次归入「" + M.categoryLabel(undo.target) + "」的 " + undo.count + " 篇日记？只恢复分类，不覆盖正文。")) return;
    runBulk(async () => {
      const result = await M.undoLastCategoryChange();
      selected.clear(); clearPreview();
      bulkStatus.textContent = "已撤销 " + result.changed + " 篇日记的归类。";
    });
  });

  function searchMatches(query) {
    if (!query) return [];
    return categoryNodes.filter(node => M.categorySearchKey(node.name).includes(query));
  }

  categorySearch.addEventListener("input", () => { if (!bulkBusy) paintChips(); });
  categorySearch.addEventListener("keydown", event => {
    if (bulkBusy) return;
    if (event.key === "Escape") {
      if (categorySearch.value) {
        event.preventDefault();
        event.stopPropagation();
        categorySearch.value = "";
        paintChips();
      } else if (activeCategory && searchOpen) {
        event.preventDefault();
        event.stopPropagation();
        searchOpen = false;
        paintChips();
        categorySearch.blur();
      } else {
        categorySearch.blur();
      }
      return;
    }
    if (event.key === "Enter") {
      const query = M.categorySearchKey(categorySearch.value);
      if (!query) return;
      const hits = searchMatches(query);
      if (!hits.length) return;
      event.preventDefault();
      const exact = hits.find(node => M.categorySearchKey(node.name) === query || M.categorySearchKey(node.leaf) === query);
      pick((exact || hits[0]).name);
    }
  });
  clearSearch.addEventListener("click", () => {
    if (bulkBusy) return;
    categorySearch.value = "";
    paintChips();
    categorySearch.focus();
  });
  backButton.addEventListener("click", () => {
    if (bulkBusy || !activeCategory) return;
    pick(M.parentOf(activeCategory) || null);
  });

  function matches(entry) {
    if (!activeCategory) return true;
    return ownOnly ? entry.category === activeCategory : M.isUnder(entry.category, activeCategory);
  }

  function visibleEntries() {
    return entries.filter(matches);
  }

  function renderMore() {
    const remaining = visibleEntries().length - shown;
    if (remaining <= 0) {
      if (moreButton && moreButton.parentNode) moreButton.remove();
      return;
    }
    if (!moreButton) {
      moreButton = make("button", "mj-load-more", "");
      moreButton.type = "button";
      moreButton.addEventListener("click", () => {
        flush(BATCH);
        saveViewState();
      });
    } else if (moreButton.parentNode) {
      moreButton.remove();
    }
    moreButton.textContent = "\u5c55\u5f00\u66f4\u591a\u65e5\u8bb0\uff08\u8fd8\u6709 " + remaining + " \u7bc7\uff09";
    listRegion.appendChild(moreButton);
  }

  function flush(count) {
    if (moreButton && moreButton.parentNode) moreButton.remove();
    const pool = visibleEntries();
    let appended = 0;
    while (shown < pool.length && appended < count) {
      const entry = pool[shown];
      if (entry.month !== lastMonth) {
        lastMonth = entry.month;
        listRegion.appendChild(make("div", "mj-index-month", entry.month));
      }
      listRegion.appendChild(entry.row);
      shown += 1;
      appended += 1;
    }
    renderMore();
  }

  function updateFoot(visibleCount) {
    footRegion.textContent = activeCategory
      ? (ownOnly ? "仅本级 " : "当前筛选 ") + visibleCount + " 篇 · 全部共 " + entries.length + " 篇日记"
      : "共 " + entries.length + " 篇日记";
  }

  function renderList(limit) {
    listRegion.replaceChildren();
    shown = 0;
    lastMonth = "";
    moreButton = null;
    const pool = visibleEntries();
    updateFoot(pool.length);
    if (!pool.length) {
      listRegion.appendChild(make("div", "mj-index-empty", ownOnly
        ? "本级暂无直接归属的日记，可切回「含子分类」查看"
        : "\u8fd9\u4e2a\u5206\u7c7b\u8fd8\u6ca1\u6709\u65e5\u8bb0"));
      return;
    }
    flush(limit || BATCH);
  }

  function setOwnOnly(next) {
    if (bulkBusy || ownOnly === next) return;
    ownOnly = next;
    shown = 0;
    saveViewState();
    paintChips();
    renderList();
    clearPreview();
    updateBulk();
  }

  function paintChips() {
    const activeNode = activeCategory ? categoryMap.get(activeCategory) : null;
    const hasChildren = !!(activeNode && activeNode.children.length);
    const parent = activeCategory ? M.parentOf(activeCategory) : "";
    const ownCount = activeCategory ? (counts.get(activeCategory) || 0) : entries.length;
    const totalCount = activeCategory ? (activeNode ? activeNode.total : entries.filter(entry => M.isUnder(entry.category, activeCategory)).length) : entries.length;
    const query = M.categorySearchKey(categorySearch.value);
    const showTop = !activeCategory || searchOpen || !!query;

    filterTop.hidden = !showTop;
    filterNav.hidden = !activeCategory;
    filterBar.classList.toggle("is-filtered", !!activeCategory);
    clearSearch.hidden = !categorySearch.value;

    pathRow.replaceChildren();
    navActions.replaceChildren();
    if (activeCategory) {
      const backTitle = "返回" + (parent ? "「" + M.categoryLabel(parent) + "」" : "全部分类");
      backButton.textContent = "‹";
      backButton.title = backTitle;
      backButton.setAttribute("aria-label", backTitle);
      backButton.disabled = bulkBusy;

      const parts = M.splitPath(activeCategory);
      [ALL, ...parts].forEach((part, i) => {
        if (i) {
          const separator = make("span", "mj-filter-separator", "›");
          separator.setAttribute("aria-hidden", "true");
          pathRow.appendChild(separator);
        }
        const path = parts.slice(0, i).join(M.SEP);
        const step = make("button", "mj-filter-path-step", part);
        step.type = "button";
        step.dataset.category = path;
        if (i === parts.length) step.setAttribute("aria-current", "page");
        step.disabled = bulkBusy;
        step.addEventListener("click", () => pick(path || null));
        pathRow.appendChild(step);
      });

      if (hasChildren) {
        const scope = make("div", "mj-filter-scope");
        scope.setAttribute("role", "group");
        scope.setAttribute("aria-label", "筛选范围");
        [
          { key: "tree", label: "含子分类 " + totalCount, active: !ownOnly, next: false },
          { key: "own", label: "仅本级 " + ownCount, active: ownOnly, next: true }
        ].forEach(item => {
          const btn = make("button", "mj-filter-scope-btn" + (item.active ? " is-active" : ""), item.label);
          btn.type = "button";
          btn.dataset.scope = item.key;
          btn.setAttribute("aria-pressed", String(item.active));
          btn.disabled = bulkBusy;
          btn.addEventListener("click", () => setOwnOnly(item.next));
          scope.appendChild(btn);
        });
        navActions.appendChild(scope);
      } else {
        navActions.appendChild(make("span", "mj-filter-inline-count", totalCount + " 篇"));
      }

      const hubLink = M.link(M.hubLink(activeCategory), "分类页 ↗", "mj-filter-hub-link");
      hubLink.title = "打开「" + M.categoryLabel(activeCategory) + "」分类页";
      hubLink.classList.toggle("is-disabled", bulkBusy);
      hubLink.setAttribute("aria-disabled", String(bulkBusy));
      hubLink.addEventListener("click", event => { if (bulkBusy) event.preventDefault(); });
      navActions.appendChild(hubLink);

      const searchToggle = make("button", "mj-small-action mj-filter-search-toggle" + (showTop ? " is-active" : ""), "⌕");
      searchToggle.type = "button";
      searchToggle.title = showTop ? "收起分类搜索" : "搜索全部分类";
      searchToggle.setAttribute("aria-label", searchToggle.title);
      searchToggle.setAttribute("aria-expanded", String(showTop));
      searchToggle.disabled = bulkBusy;
      searchToggle.addEventListener("click", () => {
        if (bulkBusy) return;
        searchOpen = !showTop;
        if (!searchOpen) categorySearch.value = "";
        paintChips();
        if (searchOpen) categorySearch.focus();
      });
      navActions.appendChild(searchToggle);
    }

    chipRow.replaceChildren();
    const showChips = !!query || !activeCategory || hasChildren;
    chipRow.hidden = !showChips;
    filterBar.classList.toggle("has-chips", showChips);

    const nodes = !showChips
      ? []
      : query
        ? searchMatches(query)
        : categoryNodes.filter(node => M.parentOf(node.name) === (activeCategory || ""));

    filterStatus.textContent = query
      ? (nodes.length ? "找到 " + nodes.length + " 个分类 · 回车或点击查看" : "未找到匹配分类")
      : activeCategory
        ? (hasChildren
          ? (ownOnly ? "仅本级 " + ownCount + " 篇" : "共 " + totalCount + " 篇 · 本级 " + ownCount + " 篇")
          : totalCount + " 篇")
        : "共 " + entries.length + " 篇";

    if (!showChips) return;

    if (!nodes.length) {
      chipRow.appendChild(make("div", "mj-filter-empty", query
        ? "没有匹配的分类，试试其他名称或路径。"
        : "暂无可选分类。"));
      return;
    }

    const row = make("div", "mj-filter-row");
    nodes.forEach(node => {
      const label = query ? M.categoryLabel(node.name) : node.leaf;
      const isActive = node.name === activeCategory;
      const chip = make("button", "mj-filter-chip");
      chip.type = "button";
      chip.dataset.category = node.name;
      if (isActive) chip.classList.add("is-active");
      if (!node.total) chip.classList.add("is-empty");
      chip.setAttribute("aria-pressed", String(isActive));
      chip.title = M.categoryLabel(node.name) + "（本级 " + node.own + " 篇，含子分类共 " + node.total + " 篇）";
      chip.setAttribute("aria-label", "查看分类：" + M.categoryLabel(node.name) + "，" + node.total + " 篇");
      chip.appendChild(make("span", "mj-filter-name", label));
      chip.appendChild(make("span", "mj-filter-count", String(node.total)));
      if (node.children.length) {
        chip.classList.add("is-ancestor");
        const arrow = make("span", "mj-filter-arrow", "›");
        arrow.setAttribute("aria-hidden", "true");
        chip.appendChild(arrow);
      }
      chip.disabled = bulkBusy;
      chip.addEventListener("click", () => pick(node.name));
      row.appendChild(chip);
    });
    chipRow.appendChild(row);
  }

  function pick(name) {
    if (bulkBusy) return;
    activeCategory = name;
    ownOnly = false;
    searchOpen = false;
    shown = 0;
    categorySearch.value = "";
    saveViewState();
    paintChips();
    renderList();
    clearPreview();
    updateBulk();
  }

  container.addEventListener("click", event => {
    if (event.target && typeof event.target.closest === "function" && event.target.closest("a.internal-link")) {
      saveViewState();
    }
  });

  const savedView = viewStore.index[stateKey];
  if (savedView && typeof savedView === "object") {
    const savedCategory = M.canonicalName(savedView.category);
    activeCategory = resolveSavedCategory(savedCategory);
    const activeNode = activeCategory ? categoryMap.get(activeCategory) : null;
    ownOnly = !!(savedView.ownOnly && activeCategory && activeCategory === savedCategory && activeNode && activeNode.children.length);
  }
  const initialBatch = savedView && Number.isFinite(savedView.shown) && savedView.shown > BATCH
    ? savedView.shown
    : BATCH;

  renderTargetPicker("");
  paintChips();
  renderList(initialBatch);
  updateBulk();
  saveViewState();
})();
