/* 墨记 · 浏览优先首页
 * 用法（ink notes/首页.md 内唯一一行）：dv.view("ink notes/脚本/首页")
 * 全部共用逻辑来自 ink notes/脚本/moji-core.js。
 * 视觉以墨记极简日历题头与素白卡片流为核心，默认纯浏览；
 * 左上角一键落笔，右上角菜单按需展开分类浏览、统一检索、月份/含图筛选与分类管理。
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
    dv.paragraph("\u26a0\ufe0f \u58a8\u8bb0\uff1a\u627e\u4e0d\u5230 ink notes/\u811a\u672c/moji-core.js\uff0c\u9996\u9875\u65e0\u6cd5\u6e32\u67d3\u3002");
    return;
  }

  const make = M.el;
  const container = dv.container;
  container.classList.add("mj-dashboard", "mj-moji-home");

  const viewStore = M.getViewStore();
  const currentPath = dv && typeof dv.current === "function" ? (dv.current()?.file?.path || "") : "";
  const resolveLeafKey = () => M.leafKey(container, currentPath);
  let homeStateKey = resolveLeafKey();

  function resetIndexLink(linkNode) {
    linkNode.addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      delete viewStore.index[resolveLeafKey()];
    });
    return linkNode;
  }

  const BATCH = 40;
  const ALL = "\u5168\u90e8";
  const MONTHS_CN = [
    "\u4e00\u6708", "\u4e8c\u6708", "\u4e09\u6708", "\u56db\u6708", "\u4e94\u6708", "\u516d\u6708",
    "\u4e03\u6708", "\u516b\u6708", "\u4e5d\u6708", "\u5341\u6708", "\u5341\u4e00\u6708", "\u5341\u4e8c\u6708"
  ];

  const pages = M.allPages();
  const todayDate = M.date("today");
  const today = M.isoDate(todayDate);
  const monthPrefix = todayDate.toFormat("yyyy-MM");
  const todayYear = today.slice(0, 4);
  const todayMonthNum = Number(today.slice(5, 7)) || (todayDate && todayDate.month) || 1;
  const todayDayNum = Number(today.slice(8, 10));
  const todayDayText = Number.isFinite(todayDayNum) && todayDayNum > 0
    ? String(todayDayNum)
    : todayDate.toFormat("d");
  const todayMonthText = MONTHS_CN[todayMonthNum - 1] || (todayMonthNum + "\u6708");
  const todayWeekdayShort = M.weekdayShort(todayDate);
  const todayMonthDay = today.slice(5, 10);

  const dateSet = new Set(pages.map(M.pageDate));
  const monthEntryCount = pages.filter(page => M.pageDate(page).startsWith(monthPrefix)).length;

  let streak = 0;
  let cursor = todayDate;
  if (!dateSet.has(cursor.toFormat("yyyy-MM-dd"))) cursor = cursor.minus({ days: 1 });
  while (dateSet.has(cursor.toFormat("yyyy-MM-dd"))) {
    streak += 1;
    cursor = cursor.minus({ days: 1 });
  }

  /* ---------- 并发预读摘要与构建卡片条目 ---------- */

  let currentPages = pages;
  let categoryList = M.categories(currentPages);
  let categoryNodes = M.flattenTree(M.categoryTree(currentPages));
  let categoryMap = new Map(categoryNodes.map(node => [node.name, node]));

  const datedPages = [];
  for (const page of pages) {
    const day = M.date(M.pageDate(page));
    if (day) datedPages.push({ page, day });
  }

  const previews = await M.loadPreviews(datedPages.map(({ page }) => app.vault.getAbstractFileByPath(page.file.path)));

  function shortTime(value) {
    const full = M.formatTime(value);
    return full.length >= 5 ? full.slice(0, 5) : full;
  }

  function buildHomeCard(page, day, preview) {
    const category = M.canonicalName(page && page.category) || M.HOLE;
    const label = M.categoryLabel(category) || M.HOLE;
    const summary = preview && (preview.longSummary || preview.summary) ? (preview.longSummary || preview.summary) : "";
    const imagePath = preview && preview.imagePath ? preview.imagePath : "";

    const card = make("article", "mj-moji-card mj-index-entry");
    card.dataset.category = category;

    const dateCol = make("div", "mj-moji-card-date");
    const dayStr = day && typeof day.toFormat === "function"
      ? day.toFormat("dd")
      : (M.pageDate(page).slice(8, 10) || "--");
    dateCol.appendChild(make("strong", "mj-moji-card-day", dayStr));
    dateCol.appendChild(make("span", "mj-moji-card-weekday", M.weekdayShort(day)));
    dateCol.appendChild(make("span", "mj-moji-card-time", shortTime(page.time)));

    const bodyCol = make("div", "mj-moji-card-body");
    const textLink = M.link(page.file.path, summary || label, "mj-index-link mj-moji-card-text");
    bodyCol.appendChild(textLink);

    card.append(dateCol, bodyCol);

    const imageFile = imagePath ? M.resolveImage(imagePath) : null;
    if (imageFile) {
      const thumb = make("img", "mj-moji-card-thumb");
      thumb.src = app.vault.getResourcePath(imageFile);
      thumb.alt = "";
      thumb.loading = "lazy";
      thumb.decoding = "async";
      card.classList.add("has-thumb");
      card.appendChild(thumb);
    }

    const tooltipParts = [label];
    if (page.mood) tooltipParts.push(String(page.mood));
    if (page.weather) tooltipParts.push(String(page.weather));
    tooltipParts.push("\u53f3\u952e\u6216\u957f\u6309\u79fb\u52a8\u5206\u7c7b\u6216\u5220\u9664");
    card.title = tooltipParts.join(" \u00b7 ");

    M.bindPageMenu(card, page, { getCategories: () => categoryList });

    card.addEventListener("click", event => {
      if (event.button !== 0 || event.defaultPrevented) return;
      if (event.target && typeof event.target.closest === "function" && event.target.closest("a.internal-link")) return;
      const selection = window.getSelection ? String(window.getSelection()) : "";
      if (selection) return;
      saveHomeState();
      textLink.click();
    });

    return { card, category, label, summary, hasImage: !!imagePath || !!imageFile };
  }

  const entries = [];
  const counts = new Map();
  datedPages.forEach(({ page, day }, i) => {
    const preview = previews[i] || { summary: "", longSummary: "", imagePath: "" };
    const built = buildHomeCard(page, day, preview);
    const dateStr = M.pageDate(page);
    const monthKey = dateStr.slice(0, 7);
    const searchText = [
      built.summary,
      built.category,
      built.label,
      dateStr,
      page.mood ? String(page.mood) : "",
      page.weather ? String(page.weather) : "",
      page.file && page.file.name ? page.file.name : ""
    ].join(" ").toLocaleLowerCase();

    counts.set(built.category, (counts.get(built.category) || 0) + 1);
    entries.push({
      row: built.card,
      page,
      day,
      date: dateStr,
      monthKey,
      month: M.chineseMonth(day),
      category: built.category,
      categoryKey: M.categorySearchKey(built.category),
      summary: built.summary,
      label: built.label,
      hasImage: built.hasImage,
      searchText
    });
  });

  function formatMonthOption(key) {
    const parts = String(key || "").split("-");
    if (parts.length !== 2) return key;
    return parts[0] + "\u5e74" + Number(parts[1]) + "\u6708";
  }

  function resolveSavedCategory(name) {
    let current = M.canonicalName(name);
    while (current) {
      if (categoryMap.has(current)) return current;
      current = M.parentOf(current);
    }
    return null;
  }

  function resolveSavedBrowse(name) {
    let current = M.canonicalName(name);
    while (current) {
      if (categoryMap.has(current)) return current;
      current = M.parentOf(current);
    }
    return "";
  }

  const savedHome = viewStore.home[homeStateKey];
  let activeCategory = null;
  let ownOnly = false;
  let activeMonth = "";
  let photosOnly = false;
  let shown = 0;
  let lastMonth = "";
  let moreButton = null;

  let drawerOpen = !!(savedHome && savedHome.drawerOpen);
  let manageOpen = !!(savedHome && savedHome.manageOpen);
  let browse = resolveSavedBrowse(savedHome && savedHome.browse);
  let editingCategory = null;
  let focusNew = false;
  let categoryError = "";
  let categoryBusy = false;

  if (savedHome && typeof savedHome === "object") {
    const savedCategory = M.canonicalName(savedHome.category);
    activeCategory = resolveSavedCategory(savedCategory);
    const activeNode = activeCategory ? categoryMap.get(activeCategory) : null;
    ownOnly = !!(savedHome.ownOnly && activeCategory && activeCategory === savedCategory && activeNode && activeNode.children.length);
    activeMonth = typeof savedHome.month === "string" ? savedHome.month : "";
    photosOnly = !!savedHome.photosOnly;
  }
  const initialBatch = savedHome && Number.isFinite(savedHome.shown) && savedHome.shown > BATCH
    ? savedHome.shown
    : BATCH;

  function saveHomeState() {
    const liveKey = resolveLeafKey();
    if (liveKey !== "default") homeStateKey = liveKey;
    const isDefault = !activeCategory && !ownOnly && !activeMonth && !photosOnly
      && shown <= BATCH && !drawerOpen && !manageOpen && !browse;
    if (isDefault) {
      delete viewStore.home[homeStateKey];
      return;
    }
    viewStore.home[homeStateKey] = {
      category: activeCategory,
      ownOnly,
      month: activeMonth,
      photosOnly,
      shown: Math.max(BATCH, shown),
      drawerOpen,
      manageOpen,
      browse
    };
  }

  /* ---------- 素白题头：左上落笔、居中大日期与一言、右上菜单 ---------- */

  const header = make("header", "mj-moji-header");

  const topbar = make("div", "mj-moji-topbar");

  const menuButton = make("button", "mj-moji-icon-btn mj-moji-menu-btn");
  menuButton.type = "button";
  menuButton.title = "\u6d4f\u89c8\u4e0e\u5206\u7c7b\u83dc\u5355";
  menuButton.setAttribute("aria-label", "\u6253\u5f00\u6d4f\u89c8\u4e0e\u5206\u7c7b\u83dc\u5355");
  menuButton.setAttribute("aria-expanded", String(drawerOpen));
  menuButton.innerHTML =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true">'
    + '<line x1="3.5" y1="6.5" x2="20.5" y2="6.5" />'
    + '<line x1="7.5" y1="12" x2="20.5" y2="12" />'
    + '<line x1="12" y1="17.5" x2="20.5" y2="17.5" />'
    + "</svg>";
  const menuDot = make("span", "mj-moji-menu-dot");
  menuDot.hidden = true;
  menuButton.appendChild(menuDot);

  const composeButton = make("button", "mj-moji-icon-btn mj-moji-compose-btn");
  composeButton.type = "button";
  composeButton.title = "\u521b\u5efa\u65e5\u8bb0";
  composeButton.setAttribute("aria-label", "\u521b\u5efa\u65e5\u8bb0");
  composeButton.innerHTML =
    '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<path d="M16.4 3.9a2.1 2.1 0 0 1 3 3L9.6 16.7 5.8 17.8l1.1-3.8L16.4 3.9z" />'
    + '<line x1="4" y1="20.5" x2="20" y2="20.5" />'
    + "</svg>";
  composeButton.addEventListener("click", async () => {
    if (composeButton.disabled) return;
    composeButton.disabled = true;
    composeButton.classList.add("is-busy");
    try {
      await M.createDiary();
      M.clearCache();
      M.refresh();
    } catch (error) {
      console.error("Failed to create diary", error);
      composeButton.disabled = false;
      composeButton.classList.remove("is-busy");
    }
  });

  topbar.append(composeButton, menuButton);

  const calendarBlock = make("div", "mj-moji-calendar");
  const bigDay = make("div", "mj-moji-day", todayDayText);
  bigDay.dataset.mojiToday = today;
  const subDate = make("div", "mj-moji-subdate");
  subDate.append(
    make("span", "", todayMonthText),
    make("span", "mj-moji-subdate-sep", "|"),
    make("span", "", todayWeekdayShort)
  );
  const hairline = make("div", "mj-moji-hairline");
  const quoteBox = make("div", "mj-moji-quote");
  quoteBox.appendChild(make("p", "mj-moji-quote-text", "\u628a\u4eca\u5929\u7559\u5728\u7eb8\u4e0a\u3002"));
  const quoteMeta = (dateSet.has(today) ? "\u4eca\u65e5\u5df2\u8bb0 \u00b7 " : "") + "\u58a8\u8bb0 \u00b7 \u5171 " + pages.length + " \u7bc7";
  quoteBox.appendChild(make("div", "mj-moji-quote-by", quoteMeta));

  calendarBlock.append(bigDay, subDate, hairline, quoteBox);
  header.append(topbar, calendarBlock);
  container.appendChild(header);

  /* ---------- 按需抽屉：统计、检索、分类浏览、筛选与工具 ---------- */

  const drawer = make("section", "mj-moji-drawer");
  drawer.setAttribute("aria-label", "\u6d4f\u89c8\u4e0e\u5206\u7c7b\u83dc\u5355");
  drawer.hidden = !drawerOpen;

  const drawerTop = make("div", "mj-moji-drawer-top");
  const drawerStats = make("div", "mj-home-stats");
  drawerStats.setAttribute("aria-label", "\u65e5\u8bb0\u7edf\u8ba1");
  [
    ["\u7d2f\u8ba1", String(pages.length), "\u7bc7"],
    ["\u672c\u6708", String(monthEntryCount), "\u7bc7"],
    ["\u8fde\u7eed", String(streak), "\u5929"]
  ].forEach(([prefix, value, unit]) => {
    const item = make("span", "mj-home-stat");
    item.append(prefix + " ", make("strong", "", value), " " + unit);
    drawerStats.appendChild(item);
  });
  const drawerClose = make("button", "mj-small-action mj-moji-drawer-close", "\u6536\u8d77");
  drawerClose.type = "button";
  drawerTop.append(drawerStats, drawerClose);

  const filterBar = make("div", "mj-index-filter");
  const filterTop = make("div", "mj-filter-top");
  const filterHead = make("div", "mj-filter-head");
  filterHead.appendChild(make("span", "mj-filter-label", "\u5206\u7c7b\u6d4f\u89c8"));
  const filterStatus = make("span", "mj-filter-status");
  filterStatus.setAttribute("role", "status");
  filterHead.appendChild(filterStatus);

  const searchRow = make("div", "mj-filter-search-row");
  const browseSearch = make("input", "mj-filter-search");
  browseSearch.type = "search";
  browseSearch.setAttribute("inputmode", "search");
  browseSearch.setAttribute("enterkeyhint", "search");
  browseSearch.placeholder = "\u641c\u7d22\u65e5\u8bb0\u6b63\u6587\u3001\u65e5\u671f\u6216\u5206\u7c7b\u2026";
  browseSearch.setAttribute("aria-label", "\u641c\u7d22\u65e5\u8bb0\u6216\u5206\u7c7b");
  const clearSearch = make("button", "mj-small-action mj-filter-clear", "\u6e05\u9664");
  clearSearch.type = "button";
  clearSearch.setAttribute("aria-label", "\u6e05\u9664\u641c\u7d22");
  clearSearch.hidden = true;
  searchRow.append(browseSearch, clearSearch);
  filterTop.append(filterHead, searchRow);
  filterBar.appendChild(filterTop);

  const filterNav = make("div", "mj-filter-nav");
  filterNav.hidden = true;
  const navTrail = make("div", "mj-filter-nav-trail");
  const backButton = make("button", "mj-small-action mj-filter-back", "");
  backButton.type = "button";
  const pathRow = make("nav", "mj-filter-path");
  pathRow.setAttribute("aria-label", "\u5f53\u524d\u5206\u7c7b\u8def\u5f84");
  navTrail.append(backButton, pathRow);
  const navActions = make("div", "mj-filter-nav-actions");
  filterNav.append(navTrail, navActions);
  filterBar.appendChild(filterNav);

  const chipRow = make("div", "mj-filter-chips");
  filterBar.appendChild(chipRow);

  const browseFilters = make("div", "mj-browse-filters");
  browseFilters.hidden = true;
  const browseFilterControls = make("div", "mj-browse-filter-controls");
  const monthSelect = make("select", "mj-browse-month");
  monthSelect.setAttribute("aria-label", "\u6309\u6708\u4efd\u7b5b\u9009");
  const photoToggle = make("button", "mj-browse-pill", "\u4ec5\u770b\u542b\u56fe");
  photoToggle.type = "button";
  photoToggle.dataset.filter = "photo";
  photoToggle.setAttribute("aria-pressed", "false");
  const resetBrowse = make("button", "mj-small-action mj-browse-reset", "\u91cd\u7f6e\u7b5b\u9009");
  resetBrowse.type = "button";
  resetBrowse.hidden = true;
  browseFilterControls.append(monthSelect, photoToggle, resetBrowse);
  const browseCount = make("span", "mj-browse-count");
  browseCount.setAttribute("role", "status");
  browseFilters.append(browseFilterControls, browseCount);

  const drawerFooter = make("div", "mj-moji-drawer-foot");
  const organizeLink = resetIndexLink(M.link("ink notes/\u65e5\u8bb0\u7d22\u5f15", "\u5168\u90e8\u65e5\u8bb0\u4e0e\u6279\u91cf\u6574\u7406", "mj-action mj-action-subtle"));
  organizeLink.title = "\u8fdb\u5165\u65e5\u8bb0\u7d22\u5f15\u8fdb\u884c\u6279\u91cf\u5f52\u7c7b\u4e0e\u64a4\u9500";
  const manageToggle = make("button", "mj-action mj-action-subtle mj-home-manage-toggle", "\u7ba1\u7406\u5206\u7c7b");
  manageToggle.type = "button";
  manageToggle.setAttribute("aria-expanded", String(manageOpen));
  drawerFooter.append(organizeLink, manageToggle);

  /* ---------- 按需分类管理（收纳在抽屉内，默认收起） ---------- */

  const categorySection = make("section", "mj-section mj-categories mj-home-manage");
  categorySection.hidden = !manageOpen;
  const categoryHead = make("div", "mj-section-head");
  const categoryTitleGroup = make("div", "mj-section-title-group");
  categoryTitleGroup.appendChild(make("h2", "", "\u5206\u7c7b\u7ba1\u7406"));
  categoryTitleGroup.appendChild(make("span", "mj-section-hint", "\u5c42\u7ea7\u7528 \u201c/\u201d \u5206\u9694\uff0c\u6700\u591a " + M.LEVEL_MAX + " \u7ea7"));
  const closeManage = make("button", "mj-small-action mj-home-manage-close", "\u6536\u8d77");
  closeManage.type = "button";
  categoryHead.append(categoryTitleGroup, closeManage);
  categorySection.appendChild(categoryHead);

  const categoryManager = make("div", "mj-category-manager");
  const categorySearch = make("input", "mj-category-input mj-category-search");
  categorySearch.type = "search";
  categorySearch.setAttribute("inputmode", "search");
  categorySearch.setAttribute("enterkeyhint", "search");
  categorySearch.placeholder = "\u641c\u7d22\u5168\u90e8\u5206\u7c7b\uff08\u540d\u79f0\u6216\u5b8c\u6574\u8def\u5f84\uff09";
  categorySearch.setAttribute("aria-label", "\u641c\u7d22\u5168\u90e8\u5206\u7c7b");
  categorySearch.addEventListener("input", () => {
    editingCategory = null;
    categoryError = "";
    renderCategoryManager();
  });
  categorySection.append(categorySearch, categoryManager);

  drawer.append(drawerTop, filterBar, browseFilters, drawerFooter, categorySection);
  container.appendChild(drawer);

  /* ---------- 主体：浅灰纸面与素白卡片流 ---------- */

  const feed = make("section", "mj-moji-feed mj-index-page");

  /* 抽屉收起且处于筛选状态时，在卡片流顶部保留极简路径条，便于直达子分类或一键清除 */
  const activeBar = make("div", "mj-moji-active-bar");
  activeBar.hidden = true;

  /* 往年同日回忆（仅无筛选且存在往年同日记录时轻轻浮现） */
  const onThisDayEntries = entries.filter(entry =>
    entry.date.length >= 10
    && entry.date.slice(5, 10) === todayMonthDay
    && entry.date.slice(0, 4) < todayYear
  );
  const onThisDayBar = make("div", "mj-on-this-day");
  if (onThisDayEntries.length) {
    onThisDayBar.appendChild(make("span", "mj-on-this-day-label", "\u90a3\u5e74\u4eca\u65e5"));
    const memoryList = make("div", "mj-on-this-day-list");
    onThisDayEntries.slice(0, 3).forEach(entry => {
      const year = entry.date.slice(0, 4);
      const item = M.link(entry.page.file.path, year + "\u5e74 \u00b7 " + (entry.summary || entry.label), "mj-on-this-day-link");
      item.title = entry.date + " \u00b7 " + entry.label;
      memoryList.appendChild(item);
    });
    onThisDayBar.appendChild(memoryList);
  } else {
    onThisDayBar.hidden = true;
  }

  const listRegion = make("div", "mj-index-list mj-moji-list");
  const footRegion = make("div", "mj-index-foot mj-moji-foot");

  feed.append(activeBar, onThisDayBar, listRegion, footRegion);
  container.appendChild(feed);

  function setDrawerOpen(next) {
    drawerOpen = !!next;
    drawer.hidden = !drawerOpen;
    menuButton.setAttribute("aria-expanded", String(drawerOpen));
    menuButton.classList.toggle("is-open", drawerOpen);
    paintActiveBar();
    saveHomeState();
  }

  function setManageOpen(next) {
    manageOpen = !!next;
    if (manageOpen && !drawerOpen) setDrawerOpen(true);
    categorySection.hidden = !manageOpen;
    manageToggle.setAttribute("aria-expanded", String(manageOpen));
    manageToggle.classList.toggle("is-active", manageOpen);
    saveHomeState();
  }

  menuButton.classList.toggle("is-open", drawerOpen);
  manageToggle.classList.toggle("is-active", manageOpen);
  menuButton.addEventListener("click", () => setDrawerOpen(!drawerOpen));
  drawerClose.addEventListener("click", () => setDrawerOpen(false));
  manageToggle.addEventListener("click", () => setManageOpen(!manageOpen));
  closeManage.addEventListener("click", () => setManageOpen(false));

  function categoryScopeEntries() {
    if (!activeCategory) return entries;
    return entries.filter(entry =>
      ownOnly ? entry.category === activeCategory : M.isUnder(entry.category, activeCategory)
    );
  }

  function currentQuery() {
    const raw = browseSearch.value.trim().toLocaleLowerCase();
    const cat = M.categorySearchKey(browseSearch.value);
    return { raw, cat };
  }

  function matchingCategoryNodes(catQuery) {
    if (!catQuery) return [];
    return categoryNodes.filter(node => M.categorySearchKey(node.name).includes(catQuery));
  }

  function visibleEntries() {
    const { raw, cat } = currentQuery();
    return categoryScopeEntries().filter(entry => {
      if (activeMonth && entry.monthKey !== activeMonth) return false;
      if (photosOnly && !entry.hasImage) return false;
      if (raw) {
        return entry.searchText.includes(raw) || (cat && entry.categoryKey.includes(cat));
      }
      return true;
    });
  }

  function hasAnyFilter() {
    const { raw } = currentQuery();
    return !!(activeCategory || activeMonth || photosOnly || raw);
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
        saveHomeState();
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
        listRegion.appendChild(make("div", "mj-moji-month", entry.month));
      }
      listRegion.appendChild(entry.row);
      shown += 1;
      appended += 1;
    }
    renderMore();
  }

  function updateFoot(visibleCount) {
    if (!entries.length) {
      footRegion.hidden = true;
      footRegion.textContent = "";
      return;
    }
    footRegion.hidden = false;
    const { raw } = currentQuery();
    if (!hasAnyFilter()) {
      footRegion.textContent = "\u5171 " + entries.length + " \u7bc7\u65e5\u8bb0";
      return;
    }
    const prefix = activeCategory && ownOnly && !activeMonth && !photosOnly && !raw
      ? "\u4ec5\u672c\u7ea7 "
      : "\u5f53\u524d\u7b5b\u9009 ";
    footRegion.textContent = prefix + visibleCount + " \u7bc7 \u00b7 \u5168\u90e8\u5171 " + entries.length + " \u7bc7\u65e5\u8bb0";
  }

  function paintActiveBar() {
    activeBar.replaceChildren();
    const filtered = hasAnyFilter();
    menuDot.hidden = !filtered;

    if (!filtered || drawerOpen) {
      activeBar.hidden = true;
      return;
    }

    activeBar.hidden = false;
    const topLine = make("div", "mj-moji-active-row");
    const trail = make("div", "mj-moji-active-trail");

    if (activeCategory) {
      const parent = M.parentOf(activeCategory);
      const back = make("button", "mj-small-action mj-filter-back", "\u2039");
      back.type = "button";
      back.title = "\u8fd4\u56de" + (parent ? "\u300c" + M.categoryLabel(parent) + "\u300d" : "\u5168\u90e8");
      back.setAttribute("aria-label", back.title);
      back.addEventListener("click", () => pickCategory(parent || null, { keepDrawer: false }));
      trail.appendChild(back);

      const parts = M.splitPath(activeCategory);
      const crumbs = make("nav", "mj-filter-path");
      crumbs.setAttribute("aria-label", "\u5f53\u524d\u7b5b\u9009\u5206\u7c7b");
      [ALL, ...parts].forEach((part, i) => {
        if (i) {
          const sep = make("span", "mj-filter-separator", "\u203a");
          sep.setAttribute("aria-hidden", "true");
          crumbs.appendChild(sep);
        }
        const path = parts.slice(0, i).join(M.SEP);
        const step = make("button", "mj-filter-path-step", part);
        step.type = "button";
        step.dataset.category = path;
        if (i === parts.length) step.setAttribute("aria-current", "page");
        step.addEventListener("click", () => pickCategory(path || null, { keepDrawer: false }));
        crumbs.appendChild(step);
      });
      trail.appendChild(crumbs);
    }

    const { raw } = currentQuery();
    if (activeMonth) trail.appendChild(make("span", "mj-moji-active-tag", formatMonthOption(activeMonth)));
    if (photosOnly) trail.appendChild(make("span", "mj-moji-active-tag", "\u4ec5\u770b\u542b\u56fe"));
    if (raw) trail.appendChild(make("span", "mj-moji-active-tag", "\u201c" + browseSearch.value.trim() + "\u201d"));

    const actions = make("div", "mj-moji-active-actions");
    const activeNode = activeCategory ? categoryMap.get(activeCategory) : null;
    const hasChildren = !!(activeNode && activeNode.children.length);
    if (activeCategory && hasChildren) {
      const ownCount = counts.get(activeCategory) || 0;
      const totalCount = activeNode ? activeNode.total : categoryScopeEntries().length;
      const scope = make("div", "mj-filter-scope");
      scope.setAttribute("role", "group");
      scope.setAttribute("aria-label", "\u7b5b\u9009\u8303\u56f4");
      [
        { key: "tree", label: "\u542b\u5b50\u5206\u7c7b " + totalCount, active: !ownOnly, next: false },
        { key: "own", label: "\u4ec5\u672c\u7ea7 " + ownCount, active: ownOnly, next: true }
      ].forEach(item => {
        const btn = make("button", "mj-filter-scope-btn" + (item.active ? " is-active" : ""), item.label);
        btn.type = "button";
        btn.dataset.scope = item.key;
        btn.setAttribute("aria-pressed", String(item.active));
        btn.addEventListener("click", () => setOwnOnly(item.next));
        scope.appendChild(btn);
      });
      actions.appendChild(scope);
    }
    if (activeCategory) {
      const hubLink = M.link(M.hubLink(activeCategory), "\u5206\u7c7b\u9875 \u2197", "mj-filter-hub-link");
      hubLink.title = "\u6253\u5f00\u300c" + M.categoryLabel(activeCategory) + "\u300d\u5206\u7c7b\u9875";
      actions.appendChild(hubLink);
    }
    const clearAll = make("button", "mj-small-action mj-moji-active-clear", "\u6e05\u9664");
    clearAll.type = "button";
    clearAll.addEventListener("click", resetAllFilters);
    actions.appendChild(clearAll);

    topLine.append(trail, actions);
    activeBar.appendChild(topLine);

    if (activeCategory && hasChildren) {
      const childRow = make("div", "mj-filter-row mj-moji-active-children");
      categoryNodes
        .filter(node => M.parentOf(node.name) === activeCategory)
        .forEach(node => {
          const chip = make("button", "mj-filter-chip");
          chip.type = "button";
          chip.dataset.category = node.name;
          if (!node.total) chip.classList.add("is-empty");
          chip.appendChild(make("span", "mj-filter-name", node.leaf));
          chip.appendChild(make("span", "mj-filter-count", String(node.total)));
          if (node.children.length) {
            chip.classList.add("is-ancestor");
            chip.appendChild(make("span", "mj-filter-arrow", "\u203a"));
          }
          chip.addEventListener("click", () => pickCategory(node.name, { keepDrawer: false }));
          childRow.appendChild(chip);
        });
      if (childRow.childNodes.length) activeBar.appendChild(childRow);
    }
  }

  function paintSecondaryFilters() {
    const scope = categoryScopeEntries();
    const monthCounts = new Map();
    scope.forEach(entry => {
      if (!entry.monthKey) return;
      monthCounts.set(entry.monthKey, (monthCounts.get(entry.monthKey) || 0) + 1);
    });
    const months = Array.from(monthCounts.entries());
    if (activeMonth && !monthCounts.has(activeMonth)) activeMonth = "";

    const monthScoped = activeMonth ? scope.filter(entry => entry.monthKey === activeMonth) : scope;
    const photoCount = monthScoped.filter(entry => entry.hasImage).length;
    const { raw } = currentQuery();

    const showMonth = months.length >= 2;
    const showPhoto = photoCount > 0 || photosOnly;
    const hasSubFilter = !!(activeMonth || photosOnly || raw);

    monthSelect.hidden = !showMonth;
    if (showMonth) {
      monthSelect.replaceChildren();
      const allOpt = make("option", "", "\u5168\u90e8\u6708\u4efd");
      allOpt.value = "";
      monthSelect.appendChild(allOpt);
      months.forEach(([key, count]) => {
        const opt = make("option", "", formatMonthOption(key) + " (" + count + ")");
        opt.value = key;
        monthSelect.appendChild(opt);
      });
      monthSelect.value = activeMonth;
    }

    photoToggle.hidden = !showPhoto;
    photoToggle.classList.toggle("is-active", photosOnly);
    photoToggle.setAttribute("aria-pressed", String(photosOnly));
    photoToggle.textContent = photoCount ? "\u4ec5\u770b\u542b\u56fe " + photoCount : "\u4ec5\u770b\u542b\u56fe";

    resetBrowse.hidden = !hasAnyFilter();

    const poolCount = visibleEntries().length;
    browseCount.textContent = hasAnyFilter() ? "\u5339\u914d " + poolCount + " \u7bc7" : "";
    browseFilters.hidden = !entries.length || (!showMonth && !showPhoto && !hasSubFilter && !activeCategory);

    if (onThisDayEntries.length) {
      onThisDayBar.hidden = hasAnyFilter();
    }
  }

  function renderList(limit) {
    listRegion.replaceChildren();
    shown = 0;
    lastMonth = "";
    moreButton = null;

    if (!entries.length) {
      updateFoot(0);
      listRegion.appendChild(make("div", "mj-empty", "\u7b2c\u4e00\u7bc7\u65e5\u8bb0\u4f1a\u663e\u793a\u5728\u8fd9\u91cc\u3002"));
      return;
    }

    const pool = visibleEntries();
    updateFoot(pool.length);
    if (!pool.length) {
      const { raw } = currentQuery();
      const emptyMessage = raw
        ? "\u6ca1\u6709\u5339\u914d\u300c" + browseSearch.value.trim() + "\u300d\u7684\u65e5\u8bb0"
        : photosOnly
          ? "\u5f53\u524d\u8303\u56f4\u6682\u65e0\u542b\u56fe\u65e5\u8bb0"
          : ownOnly
            ? "\u672c\u7ea7\u6682\u65e0\u76f4\u63a5\u5f52\u5c5e\u7684\u65e5\u8bb0\uff0c\u53ef\u5207\u56de\u300c\u542b\u5b50\u5206\u7c7b\u300d\u67e5\u770b"
            : "\u8fd9\u4e2a\u5206\u7c7b\u8fd8\u6ca1\u6709\u65e5\u8bb0";
      listRegion.appendChild(make("div", "mj-index-empty", emptyMessage));
      return;
    }

    flush(limit || BATCH);
  }

  function paintChips() {
    const activeNode = activeCategory ? categoryMap.get(activeCategory) : null;
    const hasChildren = !!(activeNode && activeNode.children.length);
    const parent = activeCategory ? M.parentOf(activeCategory) : "";
    const ownCount = activeCategory ? (counts.get(activeCategory) || 0) : entries.length;
    const totalCount = activeCategory
      ? (activeNode ? activeNode.total : entries.filter(entry => M.isUnder(entry.category, activeCategory)).length)
      : entries.length;
    const { raw, cat } = currentQuery();

    filterNav.hidden = !activeCategory;
    filterBar.classList.toggle("is-filtered", !!activeCategory);
    clearSearch.hidden = !browseSearch.value;

    pathRow.replaceChildren();
    navActions.replaceChildren();
    if (activeCategory) {
      const backTitle = "\u8fd4\u56de" + (parent ? "\u300c" + M.categoryLabel(parent) + "\u300d" : "\u5168\u90e8\u5206\u7c7b");
      backButton.textContent = "\u2039";
      backButton.title = backTitle;
      backButton.setAttribute("aria-label", backTitle);

      const parts = M.splitPath(activeCategory);
      [ALL, ...parts].forEach((part, i) => {
        if (i) {
          const separator = make("span", "mj-filter-separator", "\u203a");
          separator.setAttribute("aria-hidden", "true");
          pathRow.appendChild(separator);
        }
        const path = parts.slice(0, i).join(M.SEP);
        const step = make("button", "mj-filter-path-step", part);
        step.type = "button";
        step.dataset.category = path;
        if (i === parts.length) step.setAttribute("aria-current", "page");
        step.addEventListener("click", () => pickCategory(path || null, { keepDrawer: true }));
        pathRow.appendChild(step);
      });

      if (hasChildren) {
        const scope = make("div", "mj-filter-scope");
        scope.setAttribute("role", "group");
        scope.setAttribute("aria-label", "\u7b5b\u9009\u8303\u56f4");
        [
          { key: "tree", label: "\u542b\u5b50\u5206\u7c7b " + totalCount, active: !ownOnly, next: false },
          { key: "own", label: "\u4ec5\u672c\u7ea7 " + ownCount, active: ownOnly, next: true }
        ].forEach(item => {
          const btn = make("button", "mj-filter-scope-btn" + (item.active ? " is-active" : ""), item.label);
          btn.type = "button";
          btn.dataset.scope = item.key;
          btn.setAttribute("aria-pressed", String(item.active));
          btn.addEventListener("click", () => setOwnOnly(item.next));
          scope.appendChild(btn);
        });
        navActions.appendChild(scope);
      } else {
        navActions.appendChild(make("span", "mj-filter-inline-count", totalCount + " \u7bc7"));
      }

      const hubLink = M.link(M.hubLink(activeCategory), "\u5206\u7c7b\u9875 \u2197", "mj-filter-hub-link");
      hubLink.title = "\u6253\u5f00\u300c" + M.categoryLabel(activeCategory) + "\u300d\u5206\u7c7b\u9875";
      navActions.appendChild(hubLink);
    }

    chipRow.replaceChildren();
    const matchedCats = raw ? matchingCategoryNodes(cat) : [];
    const showChips = raw ? matchedCats.length > 0 : (!activeCategory || hasChildren);
    chipRow.hidden = !showChips;
    filterBar.classList.toggle("has-chips", showChips);

    const nodes = !showChips
      ? []
      : raw
        ? matchedCats
        : categoryNodes.filter(node => M.parentOf(node.name) === (activeCategory || ""));

    const visibleCount = visibleEntries().length;
    filterStatus.textContent = raw
      ? "\u627e\u5230 " + visibleCount + " \u7bc7\u65e5\u8bb0" + (matchedCats.length ? " \u00b7 " + matchedCats.length + " \u4e2a\u5206\u7c7b" : "")
      : activeCategory
        ? (hasChildren
          ? (ownOnly ? "\u4ec5\u672c\u7ea7 " + ownCount + " \u7bc7" : "\u5171 " + totalCount + " \u7bc7 \u00b7 \u672c\u7ea7 " + ownCount + " \u7bc7")
          : totalCount + " \u7bc7")
        : "\u5171 " + entries.length + " \u7bc7";

    if (!showChips || !nodes.length) return;

    const row = make("div", "mj-filter-row");
    nodes.forEach(node => {
      const label = raw ? M.categoryLabel(node.name) : node.leaf;
      const isActive = node.name === activeCategory;
      const chip = make("button", "mj-filter-chip");
      chip.type = "button";
      chip.dataset.category = node.name;
      if (isActive) chip.classList.add("is-active");
      if (!node.total) chip.classList.add("is-empty");
      chip.setAttribute("aria-pressed", String(isActive));
      chip.title = M.categoryLabel(node.name) + "\uff08\u672c\u7ea7 " + node.own + " \u7bc7\uff0c\u542b\u5b50\u5206\u7c7b\u5171 " + node.total + " \u7bc7\uff09";
      chip.setAttribute("aria-label", "\u67e5\u770b\u5206\u7c7b\uff1a" + M.categoryLabel(node.name) + "\uff0c" + node.total + " \u7bc7");
      chip.appendChild(make("span", "mj-filter-name", label));
      chip.appendChild(make("span", "mj-filter-count", String(node.total)));
      if (node.children.length) {
        chip.classList.add("is-ancestor");
        const arrow = make("span", "mj-filter-arrow", "\u203a");
        arrow.setAttribute("aria-hidden", "true");
        chip.appendChild(arrow);
      }
      chip.addEventListener("click", () => pickCategory(node.name));
      row.appendChild(chip);
    });
    chipRow.appendChild(row);
  }

  function paintBrowse(limit) {
    paintSecondaryFilters();
    paintChips();
    paintActiveBar();
    renderList(limit);
  }

  function pickCategory(name, options) {
    activeCategory = name;
    ownOnly = false;
    shown = 0;
    browseSearch.value = "";
    const targetNode = name ? categoryMap.get(name) : null;
    const isLeaf = !!(name && targetNode && !targetNode.children.length);
    const keepDrawer = options && options.keepDrawer !== undefined ? options.keepDrawer : !isLeaf;
    if (!keepDrawer && drawerOpen) {
      drawerOpen = false;
      drawer.hidden = true;
      menuButton.setAttribute("aria-expanded", "false");
      menuButton.classList.remove("is-open");
    }
    paintBrowse();
    saveHomeState();
  }

  function setOwnOnly(next) {
    if (ownOnly === next) return;
    ownOnly = next;
    shown = 0;
    paintBrowse();
    saveHomeState();
  }

  function resetAllFilters() {
    activeCategory = null;
    ownOnly = false;
    activeMonth = "";
    photosOnly = false;
    browseSearch.value = "";
    shown = 0;
    paintBrowse();
    saveHomeState();
  }

  browseSearch.addEventListener("input", () => {
    paintBrowse();
  });
  browseSearch.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      if (browseSearch.value) {
        event.preventDefault();
        event.stopPropagation();
        browseSearch.value = "";
        paintBrowse();
      } else {
        setDrawerOpen(false);
        browseSearch.blur();
      }
      return;
    }
    if (event.key === "Enter") {
      const { cat } = currentQuery();
      if (!cat) return;
      const hits = matchingCategoryNodes(cat);
      if (!hits.length) return;
      const exact = hits.find(node =>
        M.categorySearchKey(node.name) === cat || M.categorySearchKey(node.leaf) === cat
      );
      if (exact || hits.length === 1) {
        event.preventDefault();
        pickCategory((exact || hits[0]).name);
      }
    }
  });
  clearSearch.addEventListener("click", () => {
    browseSearch.value = "";
    paintBrowse();
    browseSearch.focus();
  });
  backButton.addEventListener("click", () => {
    if (!activeCategory) return;
    pickCategory(M.parentOf(activeCategory) || null, { keepDrawer: true });
  });
  monthSelect.addEventListener("change", () => {
    activeMonth = monthSelect.value;
    shown = 0;
    paintBrowse();
    saveHomeState();
  });
  photoToggle.addEventListener("click", () => {
    photosOnly = !photosOnly;
    shown = 0;
    paintBrowse();
    saveHomeState();
  });
  resetBrowse.addEventListener("click", resetAllFilters);

  /* ---------- 分类管理逻辑 ---------- */

  function refreshCategorySnapshot() {
    currentPages = M.allPages();
    categoryList = M.categories(currentPages);
    categoryNodes = M.flattenTree(M.categoryTree(currentPages));
    categoryMap = new Map(categoryNodes.map(node => [node.name, node]));
    if (activeCategory && !categoryMap.has(activeCategory)) {
      activeCategory = resolveSavedCategory(activeCategory);
      ownOnly = false;
    }
  }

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
      if (result && result.ok === false) throw new Error(result.error || "\u5206\u7c7b\u4fdd\u5b58\u5931\u8d25");
      if (result !== false) {
        refreshCategorySnapshot();
        paintBrowse();
        if (onSuccess) onSuccess(result);
      }
    } catch (error) {
      categoryError = error && error.message ? error.message : "\u5206\u7c7b\u4fdd\u5b58\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5";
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
    const map = categoryMap;
    const query = M.categorySearchKey(categorySearch.value);
    const up = browse ? M.parentOf(browse) : "";
    const self = browse ? map.get(browse) : null;

    const bar = make("div", "mj-category-bar");
    if (browse) {
      const back = make("button", "mj-small-action mj-category-back", "\u2039 " + (up ? M.leafOf(up) : "\u9876\u5c42"));
      back.type = "button";
      back.title = "\u8fd4\u56de\u4e0a\u4e00\u5c42";
      back.addEventListener("click", () => goTo(up));
      bar.appendChild(back);
    }
    const crumbText = make("nav", "mj-category-crumb-text");
    crumbText.setAttribute("aria-label", "\u5206\u7c7b\u8def\u5f84");
    const segments = browse ? browse.split(M.SEP) : [];
    ["\u5168\u90e8\u5206\u7c7b", ...segments].forEach((part, i) => {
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
      const selfCount = make("span", "mj-category-bar-count", self.total + " \u7bc7");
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

    const list = make("div", "mj-category-manage-list");
    const kids = [];
    map.forEach(node => {
      if (query ? M.categorySearchKey(node.name).includes(query) : (node.parent || "") === browse) kids.push(node);
    });
    kids.sort((a, b) => (a.name === M.HOLE ? 1 : 0) - (b.name === M.HOLE ? 1 : 0));

    if (query) list.appendChild(make("div", "mj-category-empty", kids.length ? "\u627e\u5230 " + kids.length + " \u4e2a\u5206\u7c7b" : "\u6ca1\u6709\u5339\u914d\u7684\u5206\u7c7b\uff0c\u8bd5\u8bd5\u5176\u4ed6\u5173\u952e\u8bcd\u3002"));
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

      const count = make("span", "mj-category-manage-count", node.total + " \u7bc7");
      count.title = "\u672c\u7ea7 " + node.own + " \u7bc7\uff0c\u542b\u5b50\u5206\u7c7b\u5171 " + node.total + " \u7bc7";
      item.appendChild(count);

      if (category !== M.HOLE) {
        const actions = make("div", "mj-category-manage-actions");
        const addChild = make("button", "mj-small-action", "\u5b50\u7c7b");
        addChild.type = "button";
        addChild.title = "\u8fdb\u5165\u300c" + node.label + "\u300d\u5e76\u65b0\u5efa\u5b50\u5206\u7c7b";
        if (M.depthOf(category) >= M.LEVEL_MAX) {
          addChild.disabled = true;
          addChild.title = "\u5df2\u8fbe\u5230 " + M.LEVEL_MAX + " \u7ea7\u4e0a\u9650";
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
      categoryManager.appendChild(make("div", "mj-category-empty", "\u5df2\u8fbe\u5230 " + M.LEVEL_MAX + " \u7ea7\u4e0a\u9650\uff0c\u4e0d\u80fd\u7ee7\u7eed\u65b0\u5efa\u5b50\u5206\u7c7b\u3002"));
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

  container.addEventListener("click", event => {
    if (event.target && typeof event.target.closest === "function" && event.target.closest("a.internal-link")) {
      saveHomeState();
    }
  });

  paintBrowse(initialBatch);
  renderCategoryManager();
  saveHomeState();

  /* 旧版分类页安全升级到有边界标记的生成区，保留用户正文与其他属性。 */
  categoryList.forEach(name => {
    const task = M.ensureHub(name);
    if (task && typeof task.catch === "function") task.catch(error => {
      console.error("\u58a8\u8bb0\uff1a\u5206\u7c7b\u9875\u66f4\u65b0\u5931\u8d25", error);
    });
  });
})();
