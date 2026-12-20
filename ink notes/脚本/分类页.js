/* 墨记 · 分类页日记列表
 * 用法（由分类页自动生成区调用）：dv.view("ink notes/脚本/分类页", { category: "分类路径" })
 * 复用 ink notes/脚本/moji-core.js；预览标题优先显示正文摘要，无正文时回退显示分类。
 */
(async () => {
  if (!window.__MOJI_CORE__ || window.__MOJI_CORE__.VERSION !== 18) {
    try {
      await dv.view("ink notes/脚本/moji-core");
    } catch (err) {
      /* core 缺失时下面会给出提示 */
    }
  }
  const M = window.__MOJI_CORE__;
  if (!M) {
    dv.paragraph("\u26a0\ufe0f \u58a8\u8bb0\uff1a\u627e\u4e0d\u5230 ink notes/\u811a\u672c/moji-core.js\uff0c\u5206\u7c7b\u9875\u65e0\u6cd5\u6e32\u67d3\u3002");
    return;
  }

  const make = M.el;
  const container = dv.container;
  container.classList.add("mj-index-page", "mj-hub-page");

  let currentPage = null;
  try {
    currentPage = dv.current();
  } catch (err) {
    currentPage = null;
  }
  const argCategory = typeof input === "string" ? input : (input && input.category);
  const hubCategory = M.canonicalName(argCategory || (currentPage && (currentPage.category_path || currentPage.category)) || "");

  const allPages = M.allPages();
  const categoryList = M.categories(allPages);
  const pages = hubCategory
    ? allPages.filter(page => M.isUnder(M.canonicalName(page && page.category) || M.HOLE, hubCategory))
    : allPages;

  if (!pages.length) {
    container.appendChild(make("div", "mj-index-empty", "\u8fd9\u4e2a\u5206\u7c7b\u8fd8\u6ca1\u6709\u65e5\u8bb0"));
    return;
  }

  const BATCH = 40;
  const datedPages = [];
  for (const page of pages) {
    const day = M.date(M.pageDate(page));
    if (day) datedPages.push({ page, day });
  }
  const previews = await M.loadPreviews(datedPages.map(({ page }) => app.vault.getAbstractFileByPath(page.file.path)));
  const entries = datedPages.map(({ page, day }, i) => ({
    page,
    day,
    preview: previews[i],
    month: M.chineseMonth(day),
    row: null
  }));

  function ensureRow(entry) {
    if (!entry.row) {
      entry.row = M.buildDiaryRow(entry.page, entry.day, entry.preview, { categories: categoryList }).row;
    }
    return entry.row;
  }

  const listRegion = make("div", "mj-index-list");
  const footRegion = make("div", "mj-index-foot", "\u5171 " + entries.length + " \u7bc7\u65e5\u8bb0");
  container.appendChild(listRegion);
  container.appendChild(footRegion);

  const pager = M.createDiaryPager(listRegion, { pageSize: BATCH, row: ensureRow });
  pager.render(entries);
})();
