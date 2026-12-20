/* 墨记 · 日记分类选择器
 * 用法：日记正文里的 dataviewjs 块
 *   dv.view("ink notes/脚本/分类选择器")
 * 行为：从 ink notes/脚本/moji-core.js 取多级分类树，面板按层级逐级进入（每层只列直接
 *       子分类），选中就写回当前笔记的 frontmatter（category / category_ref），并按需
 *       补建分类 hub 页与目录。「＋ 新建分类」建在当前所进层级下。
 */
(async () => {
  if (!window.__MOJI_CORE__ || window.__MOJI_CORE__.VERSION !== 13) {
    try {
      await dv.view("ink notes/脚本/moji-core");
    } catch (err) {
      /* core 缺失时下面会给出提示 */
    }
  }
  const M = window.__MOJI_CORE__;
  if (!M) {
    dv.paragraph("\u26a0\ufe0f \u58a8\u8bb0\uff1a\u627e\u4e0d\u5230 ink notes/\u811a\u672c/moji-core.js\uff0c\u5206\u7c7b\u9009\u62e9\u5668\u65e0\u6cd5\u6e32\u67d3\u3002");
    return;
  }

  let page = null;
  try {
    page = dv.current();
  } catch (err) {
    page = null;
  }
  const file = page && page.file
    ? app.vault.getAbstractFileByPath(page.file.path)
    : app.workspace.getActiveFile();
  if (!file || file.extension !== "md") return;

  const front = () => ((app.metadataCache.getFileCache(file) || {}).frontmatter || {});
  if (front().type !== "diary") return;

  /* 面板挂在 body 上，视图重渲染时清掉上一次留下的孤儿节点 */
  document.querySelectorAll("body > .mj-picker-panel").forEach(node => {
    if (typeof node.mojiClose === "function") node.mojiClose();
    else node.remove();
  });

  const root = dv.el("div", "");
  root.classList.add("mj-picker");

  const label = document.createElement("span");
  label.className = "mj-picker-label";
  label.textContent = "\u5206\u7c7b";

  const control = document.createElement("div");
  control.className = "mj-picker-control";

  const current = document.createElement("button");
  current.type = "button";
  current.className = "mj-picker-current";

  const panel = document.createElement("div");
  panel.className = "mj-picker-panel";
  panel.hidden = true;

  const crumb = document.createElement("div");
  crumb.className = "mj-picker-crumb";
  crumb.hidden = true;

  const tree = document.createElement("div");
  tree.className = "mj-picker-tree";
  const quick = document.createElement("div");
  quick.className = "mj-picker-quick";
  const search = document.createElement("input");
  search.type = "search";
  search.setAttribute("inputmode", "search");
  search.setAttribute("enterkeyhint", "search");
  search.className = "mj-category-input mj-category-search";
  search.placeholder = "搜索全部分类";
  search.setAttribute("aria-label", "搜索全部分类");
  search.addEventListener("input", renderLevel);

  const newToggle = document.createElement("button");
  newToggle.type = "button";
  newToggle.className = "mj-picker-new-toggle";
  newToggle.textContent = "\uff0b \u65b0\u5efa\u5206\u7c7b";

  const status = document.createElement("span");
  status.className = "mj-picker-status";
  const undoButton = document.createElement("button");
  undoButton.type = "button";
  undoButton.className = "mj-small-action mj-category-undo";

  panel.append(search, quick, crumb, tree, newToggle);
  control.append(current);
  root.append(label, control, undoButton, status);

  let pages = M.allPages();
  let list = M.categories(pages);
  let active = M.canonicalName(front().category) || M.HOLE;
  let browse = "";      /* 当前展开到的层级路径，空串表示顶层 */
  let busy = false;
  let flashTimer = 0;
  let formHost = null;
  let outsideHandler = null;
  let escHandler = null;
  let viewportHandler = null;
  let focusTimer = 0;
  let disposed = false;
  let lifecycleObserver = null;
  panel.mojiClose = closePanel;
  status.setAttribute("role", "status");

  function dispose() {
    if (disposed) return;
    disposed = true;
    closePanel();
    window.clearTimeout(flashTimer);
    window.clearTimeout(focusTimer);
    if (lifecycleObserver) lifecycleObserver.disconnect();
  }

  if (dv.component && typeof dv.component.register === "function") {
    dv.component.register(dispose);
  } else if (typeof MutationObserver !== "undefined") {
    lifecycleObserver = new MutationObserver(() => {
      if (!root.isConnected) dispose();
    });
    lifecycleObserver.observe(document.body, { childList: true, subtree: true });
  }

  function flash(text) {
    if (disposed) return;
    status.textContent = text;
    window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => {
      status.textContent = "";
    }, 2400);
  }

  function paintCurrent() {
    current.textContent = "";
    const text = document.createElement("span");
    text.className = "mj-picker-current-text";
    text.textContent = M.categoryLabel(active) || M.HOLE;
    const caret = document.createElement("span");
    caret.className = "mj-picker-caret";
    caret.textContent = "\u25be";
    current.append(text, caret);
    current.title = "\u5f53\u524d\u5206\u7c7b\uff1a" + (M.categoryLabel(active) || M.HOLE);
    current.setAttribute("aria-expanded", panel.hidden ? "false" : "true");
  }

  function paintUndo() {
    const info = M.categoryUndoInfo();
    undoButton.hidden = !info.available;
    undoButton.disabled = busy || !info.available;
    undoButton.textContent = "撤销上次归类（" + info.count + " 篇）";
    undoButton.title = "撤销归入「" + M.categoryLabel(info.target) + "」的操作，只恢复分类字段";
  }

  /* 一行子分类：有子类的点进下一层，叶子直接选中 */
  function makeNodeRow(node, searching = false) {
    const branch = !searching && node.children.length > 0;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "mj-picker-node";
    if (branch) row.classList.add("is-branch");
    if (node.name === active) row.classList.add("is-active");

    const name = document.createElement("span");
    name.className = "mj-picker-node-name";
    name.textContent = searching ? M.categoryLabel(node.name) : node.leaf;

    const tail = document.createElement("span");
    tail.className = branch ? "mj-picker-node-arrow" : "mj-picker-node-count";
    tail.textContent = node.total + " 篇" + (branch ? " ›" : "");

    row.append(name, tail);
    row.title = branch ? node.name + "\uff08\u8fdb\u5165\u5b50\u5206\u7c7b\uff09" : node.name;
    row.addEventListener("click", () => {
      if (!branch) {
        choose(node.name);
        return;
      }
      browse = node.name;
      renderLevel();
    });
    return row;
  }

  /* 「就选当前层」一行：进了子层之后仍然能选中这一级自己 */
  function makeSelfRow(node) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "mj-picker-node mj-picker-self";
    if (node.name === active) row.classList.add("is-active");

    const name = document.createElement("span");
    name.className = "mj-picker-node-name";
    name.textContent = "\u5c31\u9009\u300c" + node.leaf + "\u300d";

    const count = document.createElement("span");
    count.className = "mj-picker-node-count";
    count.textContent = (node.total || 0) + " 篇";

    row.append(name, count);
    row.title = "\u628a\u672c\u7bc7\u5f52\u5165 " + node.name;
    row.addEventListener("click", () => choose(node.name));
    return row;
  }

  /* 只渲染当前层级：面包屑 + 本级自身 + 直接子分类 */
  function renderLevel() {
    const map = M.categoryNodeMap(pages);
    const query = M.categorySearchKey(search.value);
    quick.replaceChildren();
    const shortcuts = M.quickCategories(pages);
    quick.hidden = !!query || (!shortcuts.recent.length && !shortcuts.frequent.length);
    if (!quick.hidden) {
      [["最近使用", shortcuts.recent], ["常用分类", shortcuts.frequent]].forEach(([title, names]) => {
        if (!names.length) return;
        const heading = document.createElement("div");
        heading.className = "mj-picker-quick-heading";
        heading.textContent = title;
        quick.appendChild(heading);
        names.forEach(name => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "mj-small-action mj-picker-quick-button";
          button.textContent = M.categoryLabel(name);
          button.setAttribute("aria-pressed", String(name === active));
          button.addEventListener("click", () => choose(name));
          quick.appendChild(button);
        });
      });
    }
    newToggle.hidden = !!query || M.depthOf(browse) >= M.LEVEL_MAX;
    if (query) {
      resetNew();
      crumb.hidden = true;
      tree.replaceChildren();
      const matches = Array.from(map.values()).filter(node => M.categorySearchKey(node.name).includes(query));
      matches.forEach(node => tree.appendChild(makeNodeRow(node, true)));
      if (!matches.length) {
        const empty = document.createElement("div");
        empty.className = "mj-picker-empty";
        empty.textContent = "没有匹配的分类";
        tree.appendChild(empty);
      }
      if (!panel.hidden) positionPanel();
      return;
    }
    const up = M.parentOf(browse);

    crumb.textContent = "";
    crumb.hidden = !browse;
    if (browse) {
      const back = document.createElement("button");
      back.type = "button";
      back.className = "mj-picker-back";
      back.textContent = "\u2039 " + (up ? M.leafOf(up) : "\u9876\u5c42");
      back.title = "\u8fd4\u56de\u4e0a\u4e00\u5c42";
      back.addEventListener("click", () => {
        browse = up;
        renderLevel();
      });

      const path = document.createElement("span");
      path.className = "mj-picker-crumb-path";
      path.textContent = M.categoryLabel(browse);
      crumb.append(back, path);
    }

    tree.textContent = "";
    if (browse) {
      tree.appendChild(makeSelfRow(map.get(browse) || {
        name: browse, leaf: M.leafOf(browse), total: 0
      }));
    }

    const kids = [];
    map.forEach(node => {
      if ((node.parent || "") === browse) kids.push(node);
    });
    kids.sort((a, b) => (a.name === M.HOLE ? 1 : 0) - (b.name === M.HOLE ? 1 : 0));
    kids.forEach(node => tree.appendChild(makeNodeRow(node)));

    if (!kids.length) {
      const empty = document.createElement("div");
      empty.className = "mj-picker-empty";
      empty.textContent = browse ? "\u672c\u7ea7\u6682\u65e0\u5b50\u5206\u7c7b" : "\u8fd8\u6ca1\u6709\u5206\u7c7b";
      tree.appendChild(empty);
    }

    newToggle.textContent = browse
      ? "\uff0b \u5728\u300c" + M.leafOf(browse) + "\u300d\u4e0b\u65b0\u5efa"
      : "\uff0b \u65b0\u5efa\u5206\u7c7b";

    if (!panel.hidden) positionPanel();
  }

  /* 面板挂到 body 上做 fixed 定位：避免被 dataview 块、编辑器行或滚动容器裁掉 */
  function positionPanel() {
    if (panel.hidden || disposed) return;
    const rect = current.getBoundingClientRect();
    const margin = 12;
    const gap = 6;
    const viewport = window.visualViewport;
    const viewportTop = viewport ? viewport.offsetTop : 0;
    const viewportHeight = viewport ? viewport.height : window.innerHeight;
    const viewportWidth = viewport ? viewport.width : window.innerWidth;
    const compact = M.isCompactViewport();
    panel.classList.toggle("is-mobile-sheet", compact);
    const bottom = viewportTop + viewportHeight - margin;
    const maxHeight = Math.max(0, Math.min(compact ? 420 : 340, viewportHeight - margin * 2));
    panel.style.maxHeight = maxHeight + "px";
    const width = panel.offsetWidth || Math.min(268, viewportWidth - margin * 2);
    const height = Math.min(panel.offsetHeight, maxHeight);
    const left = compact
      ? Math.max(margin, Math.round((viewportWidth - width) / 2))
      : Math.max(margin, Math.min(rect.left, viewportWidth - width - margin));
    let top = rect.bottom + gap;
    if (top + height > bottom) {
      const above = rect.top - gap - height;
      top = above >= viewportTop + margin ? above : Math.max(viewportTop + margin, bottom - height);
    }
    panel.style.left = left + "px";
    panel.style.top = top + "px";
  }

  function closePanel(restoreFocus = false) {
    panel.hidden = true;
    panel.remove();
    root.classList.remove("is-open");
    if (outsideHandler) {
      document.removeEventListener("pointerdown", outsideHandler, true);
      outsideHandler = null;
    }
    if (escHandler) {
      document.removeEventListener("keydown", escHandler, true);
      escHandler = null;
    }
    if (viewportHandler) {
      window.removeEventListener("scroll", viewportHandler, true);
      window.removeEventListener("resize", viewportHandler);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener("resize", viewportHandler);
        window.visualViewport.removeEventListener("scroll", viewportHandler);
      }
      viewportHandler = null;
    }
    window.clearTimeout(focusTimer);
    paintCurrent();
    if (restoreFocus && root.isConnected && !disposed) current.focus();
  }

  function openPanel() {
    if (disposed || busy) return;
    resetNew();
    search.value = "";
    pages = M.allPages();
    list = M.categories(pages);
    active = M.canonicalName(front().category) || M.HOLE;
    browse = M.parentOf(active) || "";
    renderLevel();
    document.body.appendChild(panel);
    panel.hidden = false;
    root.classList.add("is-open");
    positionPanel();
    paintCurrent();
    if (!M.isMobile()) search.focus();
    outsideHandler = event => {
      if (root.contains(event.target) || panel.contains(event.target)) return;
      closePanel();
    };
    escHandler = event => {
      if (event.key !== "Escape") return;
      /* 面板开着时 Esc 只用于收起面板，不要再触发 Obsidian 自己的 Esc 行为 */
      if (typeof event.stopPropagation === "function") event.stopPropagation();
      closePanel(true);
    };
    viewportHandler = event => {
      if (event && event.type === "scroll" && panel.contains(event.target)) return;
      positionPanel();
    };
    document.addEventListener("pointerdown", outsideHandler, true);
    document.addEventListener("keydown", escHandler, true);
    window.addEventListener("scroll", viewportHandler, true);
    window.addEventListener("resize", viewportHandler);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", viewportHandler);
      window.visualViewport.addEventListener("scroll", viewportHandler);
    }
  }

  function togglePanel() {
    if (panel.hidden) openPanel();
    else closePanel();
  }

  function resetNew() {
    if (formHost) {
      formHost.remove();
      formHost = null;
      if (!panel.hidden) positionPanel();
    }
  }

  function showAdd() {
    if (busy || M.depthOf(browse) >= M.LEVEL_MAX) return;
    if (formHost) {
      resetNew();
      return;
    }

    const form = document.createElement("form");
    form.className = "mj-picker-form";

    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = browse ? M.NAME_MAX : M.NAME_MAX * M.LEVEL_MAX + M.LEVEL_MAX - 1;
    input.className = "mj-category-input mj-picker-input";
    input.placeholder = browse
      ? "\u5728\u300c" + M.leafOf(browse) + "\u300d\u4e0b\u65b0\u5efa\uff081-" + M.NAME_MAX + " \u5b57\uff09"
      : "\u65b0\u5206\u7c7b\u540d\u79f0\uff081-" + M.NAME_MAX + " \u5b57\uff09";

    const save = document.createElement("button");
    save.type = "submit";
    save.className = "mj-small-action";
    save.textContent = "\u4fdd\u5b58";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "mj-small-action";
    cancel.textContent = "\u53d6\u6d88";
    cancel.addEventListener("click", () => resetNew());

    form.append(input, save, cancel);

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const raw = input.value.trim();
      const issue = M.nameIssue(raw);
      if (issue) {
        flash(issue);
        return;
      }
      const target = browse && raw.indexOf(M.SEP) < 0
        ? M.joinPath([browse, raw])
        : raw;
      await choose(target);
    });

    formHost = form;
    panel.insertBefore(form, newToggle);
    if (!panel.hidden) positionPanel();
    focusTimer = window.setTimeout(() => { if (!disposed && !panel.hidden) input.focus(); }, 0);
  }

  async function choose(name) {
    if (busy || disposed) return;
    const target = M.canonicalName(name) || M.HOLE;
    if (target === active) {
      closePanel();
      return;
    }

    busy = true;
    current.disabled = true;
    paintUndo();
    flash("\u4fdd\u5b58\u4e2d\u2026");
    try {
      if (list.indexOf(target) < 0) {
        const added = await M.addCategory(target, M.allPages());
        if (!added.ok) {
          flash(added.error);
          return;
        }
        list = added.list.slice();
      }
      await M.setCategory(file, target);
      active = target;
      pages = M.allPages();
      list = M.categories(pages);
      resetNew();
      closePanel();
      flash("\u5df2\u5f52\u5165\u300c" + M.categoryLabel(active) + "\u300d");
    } catch (err) {
      console.error("\u58a8\u8bb0\uff1a\u5206\u7c7b\u5199\u5165\u5931\u8d25", err);
      flash("\u4fdd\u5b58\u5931\u8d25");
    } finally {
      busy = false;
      current.disabled = false;
      paintUndo();
    }
  }

  current.addEventListener("click", togglePanel);
  newToggle.addEventListener("click", showAdd);
  undoButton.addEventListener("click", async () => {
    const info = M.categoryUndoInfo();
    if (busy || !info.available || !window.confirm("撤销上次归入「" + M.categoryLabel(info.target) + "」的 " + info.count + " 篇日记？只恢复分类，不覆盖正文。")) return;
    closePanel(); busy = true; current.disabled = true; paintUndo();
    try {
      const result = await M.undoLastCategoryChange();
      active = M.canonicalName(front().category) || M.HOLE;
      paintCurrent();
      flash("已撤销 " + result.changed + " 篇日记的归类");
    } catch (error) {
      flash(error.message || "撤销失败，请重试");
    } finally {
      busy = false; current.disabled = false; paintUndo();
    }
  });

  paintCurrent();
  paintUndo();
})();
