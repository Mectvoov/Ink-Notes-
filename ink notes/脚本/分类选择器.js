/* 墨记 · 日记分类选择器
 * 用法：日记正文里的 dataviewjs 块
 *   dv.view("ink notes/脚本/分类选择器")
 * 行为：从 ink notes/脚本/moji-core.js 取多级分类树，下拉面板里点一层就写回当前笔记的
 *       frontmatter（category / category_ref），并按需补建分类 hub 页与目录。
 *       支持「＋ 新建分类」时选择父级，一次建成「父/子」两级。
 */
(async () => {
  if (!window.__MOJI_CORE__) {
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

  const tree = document.createElement("div");
  tree.className = "mj-picker-tree";

  const newToggle = document.createElement("button");
  newToggle.type = "button";
  newToggle.className = "mj-picker-new-toggle";
  newToggle.textContent = "\uff0b \u65b0\u5efa\u5206\u7c7b";

  const status = document.createElement("span");
  status.className = "mj-picker-status";

  panel.append(tree, newToggle);
  control.append(current, panel);
  root.append(label, control, status);

  let pages = M.allPages();
  let list = M.categories(pages);
  let active = M.canonicalName(front().category) || M.HOLE;
  let busy = false;
  let flashTimer = 0;
  let formHost = null;
  let outsideHandler = null;
  let escHandler = null;

  function flash(text) {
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
    current.title = "\u5f53\u524d\u5206\u7c7b\uff1a" + active;
    current.setAttribute("aria-expanded", panel.hidden ? "false" : "true");
  }

  function paintTree() {
    tree.textContent = "";
    const nodes = M.flattenTree(M.categoryTree(pages));
    const seen = new Set(nodes.map(node => node.name));
    for (const name of list) {
      if (seen.has(name)) continue;
      seen.add(name);
      nodes.push({ name, label: M.categoryLabel(name), leaf: M.leafOf(name), depth: M.depthOf(name), own: 0, total: 0, children: [] });
    }

    nodes.forEach(node => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "mj-picker-node";
      row.style.setProperty("--mj-depth", String(Math.max(0, node.depth - 1)));
      if (node.name === active) row.classList.add("is-active");
      if (node.children.length) row.classList.add("is-ancestor");

      const name = document.createElement("span");
      name.className = "mj-picker-node-name";
      name.textContent = node.leaf;

      const count = document.createElement("span");
      count.className = "mj-picker-node-count";
      count.textContent = String(node.total);

      row.append(name, count);
      row.title = node.name;
      row.addEventListener("click", () => choose(node.name));
      tree.appendChild(row);
    });
  }

  function closePanel() {
    panel.hidden = true;
    root.classList.remove("is-open");
    if (outsideHandler) {
      document.removeEventListener("pointerdown", outsideHandler, true);
      outsideHandler = null;
    }
    if (escHandler) {
      document.removeEventListener("keydown", escHandler, true);
      escHandler = null;
    }
    paintCurrent();
  }

  function openPanel() {
    resetNew();
    paintTree();
    panel.hidden = false;
    root.classList.add("is-open");
    paintCurrent();
    outsideHandler = event => {
      if (!root.contains(event.target)) closePanel();
    };
    escHandler = event => {
      if (event.key === "Escape") closePanel();
    };
    document.addEventListener("pointerdown", outsideHandler, true);
    document.addEventListener("keydown", escHandler, true);
  }

  function togglePanel() {
    if (panel.hidden) openPanel();
    else closePanel();
  }

  function resetNew() {
    if (formHost) {
      formHost.remove();
      formHost = null;
    }
  }

  function showAdd() {
    if (formHost) {
      resetNew();
      return;
    }

    const form = document.createElement("form");
    form.className = "mj-picker-form";

    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = M.NAME_MAX;
    input.className = "mj-category-input mj-picker-input";
    input.placeholder = "\u65b0\u5206\u7c7b\u540d\u79f0\uff081-" + M.NAME_MAX + " \u5b57\uff09";

    const parentSelect = document.createElement("select");
    parentSelect.className = "dropdown mj-picker-parent";
    const top = document.createElement("option");
    top.value = "";
    top.textContent = "\u9876\u5c42\u5206\u7c7b";
    parentSelect.appendChild(top);
    list.forEach(name => {
      if (name === M.HOLE) return;
      const option = document.createElement("option");
      option.value = name;
      option.textContent = M.categoryLabel(name);
      parentSelect.appendChild(option);
    });

    const save = document.createElement("button");
    save.type = "submit";
    save.className = "mj-small-action";
    save.textContent = "\u4fdd\u5b58";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "mj-small-action";
    cancel.textContent = "\u53d6\u6d88";
    cancel.addEventListener("click", () => resetNew());

    form.append(input, parentSelect, save, cancel);

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const raw = input.value.trim();
      const issue = M.nameIssue(raw);
      if (issue) {
        flash(issue);
        return;
      }
      const target = parentSelect.value && raw.indexOf(M.SEP) < 0
        ? M.joinPath([parentSelect.value, raw])
        : raw;
      await choose(target);
    });

    formHost = form;
    panel.insertBefore(form, newToggle);
    window.setTimeout(() => input.focus(), 0);
  }

  async function choose(name) {
    if (busy) return;
    const target = M.canonicalName(name) || M.HOLE;
    if (target === active) {
      closePanel();
      return;
    }

    busy = true;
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
      flash("\u5df2\u5f52\u5165\u300c" + active + "\u300d");
    } catch (err) {
      console.error("\u58a8\u8bb0\uff1a\u5206\u7c7b\u5199\u5165\u5931\u8d25", err);
      flash("\u4fdd\u5b58\u5931\u8d25");
    } finally {
      busy = false;
    }
  }

  current.addEventListener("click", togglePanel);
  newToggle.addEventListener("click", showAdd);

  paintCurrent();
})();
