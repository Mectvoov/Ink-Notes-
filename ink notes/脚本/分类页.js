/* 墨记 · 分类页日记列表
 * 用法（由分类页自动生成区调用）：dv.view("ink notes/脚本/分类页", { category: "分类路径" })
 * 复用 ink notes/脚本/moji-core.js；预览标题优先显示正文摘要，无正文时回退显示分类。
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
  const entries = [];
  for (const page of pages) {
    const day = M.date(M.pageDate(page));
    if (!day) continue;

    const category = M.canonicalName(page.category) || M.HOLE;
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

    const dateBlock = make("div", "mj-index-date");
    dateBlock.appendChild(make("strong", "", day.toFormat("dd")));
    dateBlock.appendChild(make("span", "mj-index-time", M.formatTime(page.time)));
    dateBlock.appendChild(make("span", "mj-index-weekday", M.weekdayShort(day)));

    const copy = make("div", "mj-index-copy");
    copy.appendChild(M.link(page.file.path, summary || M.categoryLabel(category) || M.HOLE, "mj-index-link"));

    const meta = make("div", "mj-index-meta");
    meta.appendChild(make("span", "", M.categoryLabel(category) || M.HOLE));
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
    row.addEventListener("contextmenu", event => M.showPageMenu(event, page, categoryList));

    entries.push({ row, month: M.chineseMonth(day) });
  }

  const listRegion = make("div", "mj-index-list");
  const footRegion = make("div", "mj-index-foot", "\u5171 " + entries.length + " \u7bc7\u65e5\u8bb0");
  container.appendChild(listRegion);
  container.appendChild(footRegion);

  let shown = 0;
  let lastMonth = "";
  let moreButton = null;

  function renderMore() {
    const remaining = entries.length - shown;
    if (remaining <= 0) {
      if (moreButton && moreButton.parentNode) moreButton.remove();
      return;
    }
    if (!moreButton) {
      moreButton = make("button", "mj-load-more", "");
      moreButton.type = "button";
      moreButton.addEventListener("click", () => flush(BATCH));
    } else if (moreButton.parentNode) {
      moreButton.remove();
    }
    moreButton.textContent = "\u5c55\u5f00\u66f4\u591a\u65e5\u8bb0\uff08\u8fd8\u6709 " + remaining + " \u7bc7\uff09";
    listRegion.appendChild(moreButton);
  }

  function flush(count) {
    if (moreButton && moreButton.parentNode) moreButton.remove();
    let appended = 0;
    while (shown < entries.length && appended < count) {
      const entry = entries[shown];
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

  flush(BATCH);
})();
