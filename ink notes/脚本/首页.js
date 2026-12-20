/* 墨记 · 浏览优先首页
 * 用法（ink notes/首页.md 内唯一一行）：dv.view("ink notes/脚本/首页")
 * 全部共用逻辑来自 ink notes/脚本/moji-core.js。
 * 默认纯浏览：极简日历题头与素白卡片流，卡片 DOM 惰性按需构建并批量挂载；
 * 右上角菜单按需展开统计、统一检索、逐级分类浏览、月份/含图筛选与分类管理，左上角一键落笔。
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
    dv.paragraph("⚠️ 墨记：找不到 ink notes/脚本/moji-core.js，首页无法渲染。");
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
  const ALL = "全部";
  const MONTHS_CN = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];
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
  const todayMonthText = MONTHS_CN[todayMonthNum - 1] || (todayMonthNum + "月");
  const todayWeekdayShort = M.weekdayShort(todayDate);
  const todayMonthDay = today.slice(5, 10);

  const dateSet = new Set();
  let monthEntryCount = 0;
  for (const page of pages) {
    const d = M.pageDate(page);
    dateSet.add(d);
    if (d.startsWith(monthPrefix)) monthEntryCount += 1;
  }

  let streak = 0;
  let cursor = todayDate;
  if (!dateSet.has(cursor.toFormat("yyyy-MM-dd"))) cursor = cursor.minus({ days: 1 });
  while (dateSet.has(cursor.toFormat("yyyy-MM-dd"))) {
    streak += 1;
    cursor = cursor.minus({ days: 1 });
  }

  /* ---------- 有限并发预读摘要，卡片 DOM 延迟至渲染批次按需创建 ---------- */

  let currentPages = pages;
  let categoryList = M.categories(currentPages);
  let categoryNodes = M.flattenTree(M.categoryTree(currentPages));
  let categoryMap = new Map(categoryNodes.map(node => [node.name, node]));

  const datedPages = [];
  for (const page of pages) {
    const day = M.date(M.pageDate(page));
    if (day) datedPages.push({ page, day });
  }

  const previews = await M.loadPreviews(
    datedPages.map(({ page }) => app.vault.getAbstractFileByPath(page.file.path))
  );

  function shortTime(value) {
    const full = M.formatTime(value);
    return full.length >= 5 ? full.slice(0, 5) : full;
  }

  function ensureCard(entry) {
    if (entry.row) return entry.row;
    const { page, day, category, label, summary, imagePath } = entry;
    const card = make("article", "mj-moji-card mj-index-entry");
    card.dataset.category = category;

    const dateCol = make("div", "mj-moji-card-date");
    const dayStr = day && typeof day.toFormat === "function"
      ? day.toFormat("dd")
      : (entry.date.slice(8, 10) || "--");
    dateCol.appendChild(make("strong", "mj-moji-card-day", dayStr));
    dateCol.appendChild(make("span", "mj-moji-card-weekday", M.weekdayShort(day)));
    dateCol.appendChild(make("span", "mj-moji-card-time", shortTime(page.time)));

    const bodyCol = make("div", "mj-moji-card-body");
    const textLink = M.link(page.file.path, summary || label, "mj-index-link mj-moji-card-text");
    bodyCol.appendChild(textLink);
    const tag = action("mj-card-category", label, event => {
      event.stopPropagation();
      event.preventDefault();
      M.showPageMenu(event, page, categoryList, "category");
    });
    tag.title = "更改分类：" + label;
    tag.setAttribute("aria-label", tag.title);
    bodyCol.appendChild(tag);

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
    tooltipParts.push("右键或长按移动分类或删除");
    card.title = tooltipParts.join(" · ");

    M.bindPageMenu(card, page, { getCategories: () => categoryList });

    card.addEventListener("click", event => {
      if (event.button !== 0 || event.defaultPrevented) return;
      if (event.target && typeof event.target.closest === "function" && event.target.closest("a.internal-link")) return;
      const selection = window.getSelection ? String(window.getSelection()) : "";
      if (selection) return;
      saveHomeState();
      textLink.click();
    });

    entry.row = card;
    return card;
  }

  const entries = [];
  const counts = new Map();
  datedPages.forEach(({ page, day }, i) => {
    const preview = previews[i] || { summary: "", longSummary: "", imagePath: "" };
    const category = M.canonicalName(page && page.category) || M.HOLE;
    const label = M.categoryLabel(category) || M.HOLE;
    const summary = preview.longSummary || preview.summary || "";
    const imagePath = preview.imagePath || "";
    const dateStr = M.pageDate(page);
    const searchText = [
      summary,
      category,
      label,
      dateStr,
      page.mood ? String(page.mood) : "",
      page.weather ? String(page.weather) : "",
      page.file && page.file.name ? page.file.name : ""
    ].join(" ").toLocaleLowerCase();

    counts.set(category, (counts.get(category) || 0) + 1);
    entries.push({
      row: null,
      page,
      day,
      date: dateStr,
      monthKey: dateStr.slice(0, 7),
      month: M.chineseMonth(day),
      category,
      categoryKey: M.categorySearchKey(category),
      summary,
      label,
      imagePath,
      hasImage: !!imagePath,
      searchText
    });
  });

  function formatMonthOption(key) {
    const parts = String(key || "").split("-");
    return parts.length === 2 ? parts[0] + "年" + Number(parts[1]) + "月" : key;
  }

  const savedHome = viewStore.home[homeStateKey];
  let wide = false;
  let activeDay = savedHome?.day && dateSet.has(savedHome.day) ? savedHome.day : "";
  const expanded = new Set((savedHome?.expanded || []).filter(name => categoryMap.has(name)));
  let activeCategory = null;
  let ownOnly = false;
  let activeMonth = "";
  let photosOnly = false;
  let activeScope = entries;
  let activePool = entries;

  let drawerOpen = !!(savedHome && savedHome.drawerOpen);
  let manageOpen = !!(savedHome && savedHome.manageOpen);
  let manageRendered = false;
  let browse = M.existingCategory(categoryMap, savedHome && savedHome.browse, "");
  let editingCategory = null;
  let managedTarget = "";
  let focusNew = false;
  let categoryError = "";
  let categoryBusy = false;

  if (savedHome && typeof savedHome === "object") {
    const savedCategory = M.canonicalName(savedHome.category);
    activeCategory = M.existingCategory(categoryMap, savedCategory, null);
    const activeNode = activeCategory ? categoryMap.get(activeCategory) : null;
    ownOnly = !!(savedHome.ownOnly && activeCategory && activeCategory === savedCategory && activeNode && activeNode.children.length);
    activeMonth = typeof savedHome.month === "string" ? savedHome.month : "";
    photosOnly = !!savedHome.photosOnly;
  }
  const initialBatch = savedHome && Number.isFinite(savedHome.shown) && savedHome.shown > BATCH
    ? savedHome.shown
    : BATCH;

  function saveHomeState() {
    const shown = pager.shown;
    const liveKey = resolveLeafKey();
    if (liveKey !== "default") homeStateKey = liveKey;
    const isDefault = !activeDay && !expanded.size && !activeCategory && !ownOnly && !activeMonth && !photosOnly
      && shown <= BATCH && !drawerOpen && !manageOpen && !browse;
    if (isDefault) {
      delete viewStore.home[homeStateKey];
      return;
    }
    viewStore.home[homeStateKey] = {
      day: activeDay, expanded: [...expanded],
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

  /* ---------- 素白题头：左上菜单、居中大日期与一言、右上落笔 ---------- */

  const header = make("header", "mj-moji-header");
  const topbar = make("div", "mj-moji-topbar");

  const menuButton = make("button", "mj-moji-icon-btn mj-moji-menu-btn");
  menuButton.type = "button";
  menuButton.title = "浏览与分类菜单";
  menuButton.setAttribute("aria-label", "打开浏览与分类菜单");
  menuButton.setAttribute("aria-expanded", String(drawerOpen));
  menuButton.innerHTML =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true">'
    + '<line x1="3.5" y1="6.5" x2="20.5" y2="6.5" />'
    + '<line x1="3.5" y1="12" x2="15.5" y2="12" />'
    + '<line x1="3.5" y1="17.5" x2="11.5" y2="17.5" />'
    + "</svg>";
  const menuDot = make("span", "mj-moji-menu-dot");
  menuDot.hidden = true;
  menuButton.appendChild(menuDot);

  const composeButton = make("button", "mj-moji-icon-btn mj-moji-compose-btn");
  composeButton.type = "button";
  composeButton.title = "创建日记";
  composeButton.setAttribute("aria-label", "创建日记");
  composeButton.innerHTML =
    '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<path d="M16.5 3.6a2 2 0 0 1 2.9 2.9L9.6 16.3 5.8 17.4l1.1-3.8L16.5 3.6z" />'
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
  calendarBlock.append(bigDay, subDate);

  // 只保存本库当天的来源路径，不持久化摘录或日记正文。
  const passageKey = "ink-notes:daily-passage:v1";
  function savedPassage() {
    try {
      return app.loadLocalStorage?.(passageKey) ?? viewStore.dailyPassage;
    } catch {
      return viewStore.dailyPassage;
    }
  }

  async function dailyPassage() {
    const saved = savedPassage();
    const excluded = new Set([currentPath, "ink notes/首页.md", "ink notes/分类配置.md", "ink notes/日记索引.md"]);
    const eligible = file => file?.path?.endsWith(".md") && !excluded.has(file.path)
      && !/^ink notes\/(分类|模板|脚本)\//.test(file.path);
    async function readPassage(file) {
      const { longSummary } = await M.cachedPreview(file);
      const text = longSummary
        .replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*~`]/g, "").trim();
      if (!text || text === "今日记录" || !/[\p{L}\p{N}]/u.test(text)) return null;
      const first = text.match(/^.+?[。！？!?](?:[”」』])?/u)?.[0] || text;
      const chars = Array.from(first);
      return { file, text: chars.length > 42 ? chars.slice(0, 41).join("") + "…" : first };
    }
    // 已选来源走路径直查，不在每次 Dataview 重绘时重新扫描整个库。
    if (saved?.day === today && typeof saved.path === "string") {
      const source = app.vault.getAbstractFileByPath(saved.path);
      if (eligible(source)) {
        const current = await readPassage(source);
        if (current) return current;
      }
    }
    const pool = (app.vault.getMarkdownFiles?.() || []).filter(eligible);
    const prior = pool.findIndex(file => file.path === saved?.path);
    const previous = prior >= 0 ? pool.splice(prior, 1)[0] : null;
    if (previous && saved.day === today) {
      const current = await readPassage(previous);
      if (current) return current;
    }
    // 随机抽取，只有其他笔记都不可用时才沿用前一天的来源。
    let pick = null;
    while (!pick && pool.length) {
      const index = Math.floor(Math.random() * pool.length);
      const file = pool[index];
      pool[index] = pool[pool.length - 1];
      pool.pop();
      pick = await readPassage(file);
    }
    if (!pick && previous && saved.day !== today) pick = await readPassage(previous);
    if (pick) {
      // 同时打开多个首页时，优先采用先完成抽取的标签页的结果。
      const latest = savedPassage();
      if (latest?.day === today && latest.path !== saved?.path && latest.path !== pick.file.path) {
        const file = app.vault.getAbstractFileByPath(latest.path);
        if (eligible(file)) pick = await readPassage(file) || pick;
      }
      const record = { day: today, path: pick.file.path };
      viewStore.dailyPassage = record;
      try { app.saveLocalStorage?.(passageKey, record); }
      catch { /* 本地存储不可写时，保留本次会话的选择。 */ }
    }
    return pick;
  }

  const passage = await dailyPassage();
  if (passage) {
    const quoteBox = make("div", "mj-moji-quote");
    const credit = make("div", "mj-moji-quote-by");
    const source = M.link(passage.file.path, passage.file.basename, "mj-quote-source");
    source.title = passage.file.path;
    credit.appendChild(source);
    quoteBox.append(make("p", "mj-moji-quote-text", passage.text), credit);
    calendarBlock.append(make("div", "mj-moji-hairline"), quoteBox);
  }
  header.append(topbar, calendarBlock);
  container.appendChild(header);

  /* ---------- 按需抽屉：统计、检索、分类浏览、筛选与分类管理 ---------- */

  const drawer = make("section", "mj-moji-drawer");
  drawer.setAttribute("aria-label", "浏览与分类菜单");
  drawer.hidden = !drawerOpen;

  const drawerTop = make("div", "mj-moji-drawer-top");
  const drawerStats = make("div", "mj-home-stats");
  drawerStats.setAttribute("aria-label", "日记统计");
  [
    ["累计", String(pages.length), "篇"],
    ["本月", String(monthEntryCount), "篇"],
    ["连续", String(streak), "天"]
  ].forEach(([prefix, value, unit]) => {
    const item = make("span", "mj-home-stat");
    item.append(prefix + " ", make("strong", "", value), " " + unit);
    drawerStats.appendChild(item);
  });
  const drawerClose = make("button", "mj-small-action mj-moji-drawer-close", "收起");
  drawerClose.type = "button";
  drawerTop.append(drawerStats, drawerClose);

  const filterBar = make("div", "mj-index-filter");
  const filterTop = make("div", "mj-filter-top");
  const filterHead = make("div", "mj-filter-head");
  filterHead.appendChild(make("span", "mj-filter-label", "分类浏览"));
  const filterStatus = make("span", "mj-filter-status");
  filterStatus.setAttribute("role", "status");
  filterHead.appendChild(filterStatus);

  const searchRow = make("div", "mj-filter-search-row");
  const browseSearch = make("input", "mj-filter-search");
  browseSearch.type = "search";
  browseSearch.setAttribute("inputmode", "search");
  browseSearch.setAttribute("enterkeyhint", "search");
  browseSearch.placeholder = "搜索日记正文、日期或分类…";
  browseSearch.setAttribute("aria-label", "搜索日记或分类");
  const clearSearch = make("button", "mj-small-action mj-filter-clear", "清除");
  clearSearch.type = "button";
  clearSearch.setAttribute("aria-label", "清除搜索");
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
  pathRow.setAttribute("aria-label", "当前分类路径");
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
  monthSelect.setAttribute("aria-label", "按月份筛选");
  const photoToggle = make("button", "mj-browse-pill", "仅看含图");
  photoToggle.type = "button";
  photoToggle.dataset.filter = "photo";
  photoToggle.setAttribute("aria-pressed", "false");
  const resetBrowse = make("button", "mj-small-action mj-browse-reset", "重置筛选");
  resetBrowse.type = "button";
  resetBrowse.hidden = true;
  browseFilterControls.append(monthSelect, photoToggle, resetBrowse);
  const browseCount = make("span", "mj-browse-count");
  browseCount.setAttribute("role", "status");
  browseFilters.append(browseFilterControls, browseCount);

  const drawerFooter = make("div", "mj-moji-drawer-foot");
  const organizeLink = resetIndexLink(M.link("ink notes/日记索引", "全部日记与批量整理", "mj-action mj-action-subtle"));
  organizeLink.title = "进入日记索引进行批量归类与撤销";
  const manageToggle = make("button", "mj-action mj-action-subtle mj-home-manage-toggle", "管理分类");
  manageToggle.type = "button";
  manageToggle.setAttribute("aria-expanded", String(manageOpen));
  drawerFooter.append(organizeLink, manageToggle);

  /* ---------- 按需分类管理（默认收起且延迟构建） ---------- */

  const categorySection = make("section", "mj-section mj-categories mj-home-manage");
  categorySection.hidden = !manageOpen;
  const categoryHead = make("div", "mj-section-head");
  const categoryTitleGroup = make("div", "mj-section-title-group");
  categoryTitleGroup.appendChild(make("h2", "", "分类管理"));
  categoryTitleGroup.appendChild(make("span", "mj-section-hint", "层级用 “/” 分隔，最多 " + M.LEVEL_MAX + " 级"));
  const closeManage = make("button", "mj-small-action mj-home-manage-close", "返回浏览");
  closeManage.type = "button";
  categoryHead.append(categoryTitleGroup, closeManage);
  categorySection.appendChild(categoryHead);

  const categoryManager = make("div", "mj-category-manager");
  const categorySearch = make("input", "mj-category-input mj-category-search");
  categorySearch.type = "search";
  categorySearch.setAttribute("inputmode", "search");
  categorySearch.setAttribute("enterkeyhint", "search");
  categorySearch.placeholder = "搜索全部分类（名称或完整路径）";
  categorySearch.setAttribute("aria-label", "搜索全部分类");
  categorySearch.addEventListener("input", () => {
    managedTarget = "";
    editingCategory = null;
    categoryError = "";
    renderCategoryManager();
  });
  categorySection.append(categorySearch, categoryManager);

  function action(cls, label, handler) {
    const button = make("button", cls, label);
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
  }

  // 同一个抽屉随笔记栏宽度切换，不另建分类或筛选数据源。
  const tools = make("nav", "mj-journal-tools");
  tools.setAttribute("aria-label", "日记导航");
  const icons = {
    write: "M12 5v14M5 12h14",
    all: "M4 4h16v16H4zM8 4v16m4-11h4m-4 4h3",
    calendar: "M4 5h16v15H4zM8 3v4m8-4v4M4 10h16M8 14h1m3 0h1m3 0h1",
    trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"
  };
  function tool(cls, label, icon, handler) {
    const button = action("mj-journal-tool " + cls, label, handler);
    const glyph = make("span", "mj-tool-glyph");
    glyph.setAttribute("aria-hidden", "true");
    glyph.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="' + icons[icon] + '"/></svg>';
    button.prepend(glyph);
    tools.appendChild(button);
    return button;
  }
  tool("mj-new-entry", "写日记", "write", () => composeButton.click());
  const allButton = tool("mj-all-diaries", "全部日记", "all", () => {
    setManageOpen(false);
    calendar.hidden = true;
    resetAllFilters();
    if (!wide) setDrawerOpen(false);
  });
  allButton.appendChild(make("span", "mj-tool-count", String(entries.length)));
  const calendar = make("section", "mj-day-grid");
  calendar.hidden = true;
  calendar.setAttribute("aria-label", "按日期浏览日记");
  let calendarMonth = activeDay.slice(0, 7) || activeMonth || monthPrefix;
  const calendarButton = tool("mj-open-calendar", "日历", "calendar", () => {
    calendar.hidden = !calendar.hidden;
    if (!calendar.hidden) {
      calendarMonth = activeDay.slice(0, 7) || activeMonth || monthPrefix;
      renderCalendar();
    }
    calendarButton.setAttribute("aria-expanded", String(!calendar.hidden));
  });
  calendarButton.setAttribute("aria-expanded", "false");
  tool("mj-open-trash", "回收站", "trash", async () => {
    const option = app.vault.getConfig?.("trashOption");
    try {
      if (option === "local" && app.commands?.executeCommandById("workspace:show-trash")) return;
      if (option === "system" && !M.isMobile() && typeof require === "function") {
        const os = require("os");
        if (os.platform() === "darwin") {
          const error = await require("electron").shell.openPath(require("path").join(os.homedir(), ".Trash"));
          if (!error) return;
        }
      }
    } catch (_) { /* 系统不允许打开时给出手动路径。 */ }
    M.notify(option === "local" ? "请在仓库的 .trash 目录查看已删除文件。" :
      option === "system" ? "请在设备的系统回收站中查看已删除日记。" : "当前仓库未启用回收站，请检查「文件与链接」中的删除设置。");
  });

  function renderCalendar() {
    const [year, month] = calendarMonth.split("-").map(Number);
    const shift = delta => {
      calendarMonth = new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7);
      renderCalendar();
      calendar.querySelector(delta < 0 ? ".mj-prev" : ".mj-next")?.focus();
    };
    const prev = action("mj-prev", "‹", () => shift(-1));
    const next = action("mj-next", "›", () => shift(1));
    prev.setAttribute("aria-label", "上个月");
    next.setAttribute("aria-label", "下个月");
    calendar.replaceChildren(prev, make("strong", "", formatMonthOption(calendarMonth)), next);
    for (const name of "一二三四五六日") calendar.appendChild(make("span", "", name));
    const offset = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
    const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
    for (let day = 1; day <= length; day++) {
      const key = calendarMonth + "-" + String(day).padStart(2, "0");
      const cell = action("mj-calendar-day", String(day), () => {
        activeDay = activeDay === key ? "" : key;
        activeMonth = "";
        paintBrowse();
        if (!wide) setDrawerOpen(false);
        saveHomeState();
      });
      cell.dataset.day = key;
      cell.setAttribute("aria-label", key);
      cell.setAttribute("aria-pressed", String(activeDay === key));
      if (key === today) cell.setAttribute("aria-current", "date");
      if (day === 1) cell.style.gridColumnStart = String(offset + 1);
      cell.disabled = !dateSet.has(key);
      calendar.appendChild(cell);
    }
  }

  const createCategory = action("mj-create-category", "＋", () => {
    setManageOpen(true);
    goTo("", { focusNew: true });
  });
  createCategory.setAttribute("aria-label", "新建顶层分类");
  createCategory.title = "新建顶层分类";
  filterHead.appendChild(createCategory);
  organizeLink.textContent = "批量整理";
  const undoMove = action("mj-undo-move", "撤销归类", async () => {
    const undo = M.categoryUndoInfo();
    if (!M.confirmCategoryUndo(undo)) return;
    undoMove.disabled = true;
    try { await M.undoLastCategoryChange(); }
    catch (error) { M.notify(error.message || "撤销失败"); }
    finally { undoMove.disabled = false; undoMove.hidden = !M.categoryUndoInfo().available; }
  });
  undoMove.hidden = !M.categoryUndoInfo().available;
  drawerFooter.appendChild(undoMove);
  drawer.append(drawerTop, tools, calendar, filterBar, browseFilters, drawerFooter, categorySection);
  container.appendChild(drawer);

  /* ---------- 主体：浅灰纸面与素白卡片流 ---------- */

  const feed = make("section", "mj-moji-feed mj-index-page");
  const activeBar = make("div", "mj-moji-active-bar");
  activeBar.hidden = true;

  const onThisDayEntries = entries.filter(entry =>
    entry.date.length >= 10
    && entry.date.slice(5, 10) === todayMonthDay
    && entry.date.slice(0, 4) < todayYear
  );
  const onThisDayBar = make("div", "mj-on-this-day");
  if (onThisDayEntries.length) {
    onThisDayBar.appendChild(make("span", "mj-on-this-day-label", "那年今日"));
    const memoryList = make("div", "mj-on-this-day-list");
    onThisDayEntries.slice(0, 3).forEach(entry => {
      const year = entry.date.slice(0, 4);
      const item = M.link(entry.page.file.path, year + "年 · " + (entry.summary || entry.label), "mj-on-this-day-link");
      item.title = entry.date + " · " + entry.label;
      memoryList.appendChild(item);
    });
    onThisDayBar.appendChild(memoryList);
  } else {
    onThisDayBar.hidden = true;
  }

  const listRegion = make("div", "mj-index-list mj-moji-list");
  const pager = M.createDiaryPager(listRegion, {
    pageSize: BATCH, monthClass: "mj-moji-month", row: ensureCard, onMore: saveHomeState
  });
  const footRegion = make("div", "mj-index-foot mj-moji-foot");

  feed.append(activeBar, onThisDayBar, listRegion, footRegion);
  container.appendChild(feed);

  function syncDrawer() {
    drawer.hidden = !wide && !drawerOpen;
    menuButton.setAttribute("aria-expanded", String(drawerOpen));
    menuButton.classList.toggle("is-open", drawerOpen);
  }

  function setDrawerOpen(next) {
    if (categoryBusy) return;
    drawerOpen = !!next;
    syncDrawer();
    paintActiveBar();
    saveHomeState();
  }

  function setManageOpen(next) {
    if (categoryBusy) return;
    manageOpen = !!next;
    if (!manageOpen && managedTarget) {
      managedTarget = "";
      categorySearch.value = "";
      manageRendered = false;
    }
    if (manageOpen && !wide && !drawerOpen) setDrawerOpen(true);
    categorySection.hidden = !manageOpen;
    drawer.classList.toggle("is-managing", manageOpen);
    manageToggle.setAttribute("aria-expanded", String(manageOpen));
    manageToggle.classList.toggle("is-active", manageOpen);
    if (manageOpen && !manageRendered) renderCategoryManager();
    saveHomeState();
  }

  syncDrawer();
  manageToggle.classList.toggle("is-active", manageOpen);
  menuButton.addEventListener("click", () => setDrawerOpen(!drawerOpen));
  drawerClose.addEventListener("click", () => setDrawerOpen(false));
  manageToggle.addEventListener("click", () => setManageOpen(!manageOpen));
  closeManage.addEventListener("click", () => setManageOpen(false));

  /* ---------- 共享 UI 构建与单次筛选计算 ---------- */

  function currentQuery() {
    const raw = browseSearch.value.trim().toLocaleLowerCase();
    const cat = M.categorySearchKey(browseSearch.value);
    return { raw, cat };
  }

  function recomputePools() {
    activeScope = !activeCategory
      ? entries
      : entries.filter(entry =>
        ownOnly ? entry.category === activeCategory : M.isUnder(entry.category, activeCategory)
      );
    const { raw, cat } = currentQuery();
    activePool = (!activeDay && !activeMonth && !photosOnly && !raw)
      ? activeScope
      : activeScope.filter(entry => {
        if (activeDay && entry.date !== activeDay) return false;
        if (activeMonth && entry.monthKey !== activeMonth) return false;
        if (photosOnly && !entry.hasImage) return false;
        if (raw) return entry.searchText.includes(raw) || (cat && entry.categoryKey.includes(cat));
        return true;
      });
  }

  function hasAnyFilter() {
    return !!(activeDay || activeCategory || activeMonth || photosOnly || browseSearch.value.trim());
  }

  function appendPathSteps(targetNav, categoryPath, keepDrawer) {
    const parts = M.splitPath(categoryPath);
    [ALL, ...parts].forEach((part, i) => {
      if (i) {
        const sep = make("span", "mj-filter-separator", "›");
        sep.setAttribute("aria-hidden", "true");
        targetNav.appendChild(sep);
      }
      const path = parts.slice(0, i).join(M.SEP);
      const step = make("button", "mj-filter-path-step", part);
      step.type = "button";
      step.dataset.category = path;
      if (i === parts.length) step.setAttribute("aria-current", "page");
      step.addEventListener("click", () => pickCategory(path || null, { keepDrawer }));
      targetNav.appendChild(step);
    });
  }

  function buildScopeGroup(totalCount, ownCount) {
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
      btn.addEventListener("click", () => setOwnOnly(item.next));
      scope.appendChild(btn);
    });
    return scope;
  }

  function updateFoot(visibleCount) {
    if (!entries.length) {
      footRegion.hidden = true;
      footRegion.textContent = "";
      return;
    }
    footRegion.hidden = false;
    const raw = browseSearch.value.trim();
    if (!hasAnyFilter()) {
      footRegion.textContent = "共 " + entries.length + " 篇日记";
      return;
    }
    const prefix = activeCategory && ownOnly && !activeMonth && !photosOnly && !raw
      ? "仅本级 "
      : "当前筛选 ";
    footRegion.textContent = prefix + visibleCount + " 篇 · 全部共 " + entries.length + " 篇日记";
  }

  function paintActiveBar() {
    activeBar.replaceChildren();
    const filtered = hasAnyFilter();
    menuDot.hidden = !filtered;

    if (!filtered || (!wide && drawerOpen)) {
      activeBar.hidden = true;
      return;
    }

    activeBar.hidden = false;
    const topLine = make("div", "mj-moji-active-row");
    const trail = make("div", "mj-moji-active-trail");

    if (activeCategory) {
      const parent = M.parentOf(activeCategory);
      const back = make("button", "mj-small-action mj-filter-back", "‹");
      back.type = "button";
      back.title = "返回" + (parent ? "「" + M.categoryLabel(parent) + "」" : "全部");
      back.setAttribute("aria-label", back.title);
      back.addEventListener("click", () => pickCategory(parent || null, { keepDrawer: false }));
      trail.appendChild(back);

      const crumbs = make("nav", "mj-filter-path");
      crumbs.setAttribute("aria-label", "当前筛选分类");
      appendPathSteps(crumbs, activeCategory, false);
      trail.appendChild(crumbs);
    }

    const raw = browseSearch.value.trim();
    if (activeDay) trail.appendChild(make("span", "mj-moji-active-tag", activeDay));
    if (activeMonth) trail.appendChild(make("span", "mj-moji-active-tag", formatMonthOption(activeMonth)));
    if (photosOnly) trail.appendChild(make("span", "mj-moji-active-tag", "仅看含图"));
    if (raw) trail.appendChild(make("span", "mj-moji-active-tag", "“" + raw + "”"));

    const actions = make("div", "mj-moji-active-actions");
    const activeNode = activeCategory ? categoryMap.get(activeCategory) : null;
    const hasChildren = !!(activeNode && activeNode.children.length);
    if (activeCategory && hasChildren) {
      const ownCount = counts.get(activeCategory) || 0;
      const totalCount = activeNode ? activeNode.total : activeScope.length;
      actions.appendChild(buildScopeGroup(totalCount, ownCount));
    }
    if (activeCategory) {
      const hubLink = M.link(M.hubLink(activeCategory), "分类页 ↗", "mj-filter-hub-link");
      hubLink.title = "打开「" + M.categoryLabel(activeCategory) + "」分类页";
      actions.appendChild(hubLink);
    }
    const clearAll = make("button", "mj-small-action mj-moji-active-clear", "清除");
    clearAll.type = "button";
    clearAll.addEventListener("click", resetAllFilters);
    actions.appendChild(clearAll);

    topLine.append(trail, actions);
    activeBar.appendChild(topLine);

    if (!wide && activeCategory && hasChildren) {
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
            chip.appendChild(make("span", "mj-filter-arrow", "›"));
          }
          chip.addEventListener("click", () => pickCategory(node.name, { keepDrawer: false }));
          childRow.appendChild(chip);
        });
      if (childRow.childNodes.length) activeBar.appendChild(childRow);
    }
  }

  function paintSecondaryFilters() {
    const monthCounts = new Map();
    activeScope.forEach(entry => {
      if (entry.monthKey) monthCounts.set(entry.monthKey, (monthCounts.get(entry.monthKey) || 0) + 1);
    });
    const months = Array.from(monthCounts.entries());
    if (activeMonth && !monthCounts.has(activeMonth)) {
      activeMonth = "";
      recomputePools();
    }

    let photoCount = 0;
    for (const entry of activeScope) {
      if ((!activeMonth || entry.monthKey === activeMonth) && entry.hasImage) photoCount += 1;
    }
    const raw = browseSearch.value.trim();

    const showMonth = months.length >= 2;
    const showPhoto = photoCount > 0 || photosOnly;
    const hasSubFilter = !!(activeDay || activeMonth || photosOnly || raw);

    monthSelect.hidden = !showMonth;
    if (showMonth) {
      monthSelect.replaceChildren();
      const allOpt = make("option", "", "全部月份");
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
    photoToggle.textContent = photoCount ? "仅看含图 " + photoCount : "仅看含图";

    const filtered = hasAnyFilter();
    resetBrowse.hidden = !filtered;
    browseCount.textContent = filtered ? "匹配 " + activePool.length + " 篇" : "";
    browseFilters.hidden = !entries.length || (!showMonth && !showPhoto && !hasSubFilter && !activeCategory);

    if (onThisDayEntries.length) onThisDayBar.hidden = filtered;
  }

  function renderList(limit) {
    pager.render(activePool, limit || BATCH);

    if (!entries.length) {
      updateFoot(0);
      listRegion.appendChild(make("div", "mj-empty", "第一篇日记会显示在这里。"));
      return;
    }

    updateFoot(activePool.length);
    if (!activePool.length) {
      const raw = browseSearch.value.trim();
      const emptyMessage = activeDay ? activeDay + " 没有符合当前筛选的日记" : raw
        ? "没有匹配「" + raw + "」的日记"
        : photosOnly
          ? "当前范围暂无含图日记"
          : ownOnly
            ? "本级暂无直接归属的日记，可切回「含子分类」查看"
            : "这个分类还没有日记";
      listRegion.appendChild(make("div", "mj-index-empty", emptyMessage));
      return;
    }

  }

  function paintChips() {
    const activeNode = activeCategory ? categoryMap.get(activeCategory) : null;
    const hasChildren = !!(activeNode && activeNode.children.length);
    const parent = activeCategory ? M.parentOf(activeCategory) : "";
    const ownCount = activeCategory ? (counts.get(activeCategory) || 0) : entries.length;
    const totalCount = activeCategory
      ? (activeNode ? activeNode.total : activeScope.length)
      : entries.length;
    const { raw, cat } = currentQuery();

    filterNav.hidden = !activeCategory;
    filterBar.classList.toggle("is-filtered", !!activeCategory);
    clearSearch.hidden = !browseSearch.value;

    pathRow.replaceChildren();
    navActions.replaceChildren();
    if (activeCategory) {
      const backTitle = "返回" + (parent ? "「" + M.categoryLabel(parent) + "」" : "全部分类");
      backButton.textContent = "‹";
      backButton.title = backTitle;
      backButton.setAttribute("aria-label", backTitle);

      appendPathSteps(pathRow, activeCategory, true);

      if (hasChildren) navActions.appendChild(buildScopeGroup(totalCount, ownCount));
      else navActions.appendChild(make("span", "mj-filter-inline-count", totalCount + " 篇"));

      const hubLink = M.link(M.hubLink(activeCategory), "分类页 ↗", "mj-filter-hub-link");
      hubLink.title = "打开「" + M.categoryLabel(activeCategory) + "」分类页";
      navActions.appendChild(hubLink);
    }

    chipRow.replaceChildren();
    const matchedCats = raw ? M.searchCategoryNodes(categoryNodes, cat) : [];
    const showChips = raw ? matchedCats.length > 0 : (wide || !activeCategory || hasChildren);
    chipRow.hidden = !showChips;
    filterBar.classList.toggle("has-chips", showChips);

    const nodes = !showChips
      ? []
      : raw
        ? matchedCats
        : categoryNodes.filter(node => {
          if (!wide) return node.parent === (activeCategory || "");
          for (let p = node.parent; p; p = M.parentOf(p)) if (!expanded.has(p)) return false;
          return true;
        });

    filterStatus.textContent = raw
      ? "找到 " + activePool.length + " 篇日记" + (matchedCats.length ? " · " + matchedCats.length + " 个分类" : "")
      : activeCategory
        ? (hasChildren
          ? (ownOnly ? "仅本级 " + ownCount + " 篇" : "共 " + totalCount + " 篇 · 本级 " + ownCount + " 篇")
          : totalCount + " 篇")
        : "共 " + entries.length + " 篇";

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
      chip.title = M.categoryLabel(node.name) + "（本级 " + node.own + " 篇，含子分类共 " + node.total + " 篇）";
      chip.setAttribute("aria-label", "查看分类：" + M.categoryLabel(node.name) + "，" + node.total + " 篇");
      chip.appendChild(make("span", "mj-filter-name", label));
      chip.appendChild(make("span", "mj-filter-count", String(node.total)));
      if (!wide && node.children.length) {
        chip.classList.add("is-ancestor");
        const arrow = make("span", "mj-filter-arrow", "›");
        arrow.setAttribute("aria-hidden", "true");
        chip.appendChild(arrow);
      }
      chip.addEventListener("click", event => {
        pickCategory(node.name);
        if (!event.detail && wide) {
          Array.from(chipRow.querySelectorAll(".mj-filter-chip")).find(el => el.dataset.category === node.name)?.focus();
        }
      });
      const line = make("div", "mj-branch-line");
      line.style.setProperty("--depth", String(raw ? 0 : node.depth - 1));
      if (wide && !raw && node.children.length) {
        const open = expanded.has(node.name);
        const toggle = action("mj-branch-toggle", open ? "⌄" : "›", event => {
          if (open) expanded.delete(node.name);
          else expanded.add(node.name);
          paintChips();
          saveHomeState();
          if (event.detail === 0) Array.from(chipRow.querySelectorAll("[data-branch]")).find(el => el.dataset.branch === node.name)?.focus();
        });
        toggle.dataset.branch = node.name;
        toggle.setAttribute("aria-label", (open ? "折叠" : "展开") + node.label);
        toggle.setAttribute("aria-expanded", String(open));
        line.appendChild(toggle);
      }
      line.appendChild(chip);
      if (node.name !== M.HOLE) {
        const more = action("mj-branch-more", "⋯", () => {
          setManageOpen(true);
          goTo(M.parentOf(node.name), { target: node.name });
          categorySection.querySelector(".mj-category-manage-actions button:not(:disabled)")?.focus();
        });
        more.dataset.manage = node.name;
        more.title = "管理「" + node.label + "」";
        more.setAttribute("aria-label", more.title);
        line.appendChild(more);
      }
      row.appendChild(line);
    });
    chipRow.appendChild(row);
  }

  function paintBrowse(limit) {
    recomputePools();
    paintSecondaryFilters();
    allButton.setAttribute("aria-pressed", String(!hasAnyFilter()));
    calendarButton.setAttribute("aria-expanded", String(!calendar.hidden));
    calendarButton.setAttribute("aria-pressed", String(!!activeDay));
    if (!calendar.hidden) renderCalendar();
    paintChips();
    paintActiveBar();
    renderList(limit);
  }

  function pickCategory(name, options) {
    activeCategory = name;
    for (let path = name; path; path = M.parentOf(path)) {
      if (categoryMap.get(path)?.children.length) expanded.add(path);
    }
    ownOnly = false;
    browseSearch.value = "";
    const targetNode = name ? categoryMap.get(name) : null;
    const isLeaf = !!(name && targetNode && !targetNode.children.length);
    const keepDrawer = options && options.keepDrawer !== undefined ? options.keepDrawer : !isLeaf;
    if (!wide && !keepDrawer && drawerOpen) {
      drawerOpen = false;
      syncDrawer();
    }
    paintBrowse();
    saveHomeState();
  }

  function setOwnOnly(next) {
    if (ownOnly === next) return;
    ownOnly = next;
    paintBrowse();
    saveHomeState();
  }

  function resetAllFilters() {
    activeDay = "";
    activeCategory = null;
    ownOnly = false;
    activeMonth = "";
    photosOnly = false;
    browseSearch.value = "";
    paintBrowse();
    saveHomeState();
  }

  browseSearch.addEventListener("input", () => paintBrowse());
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
      const hits = M.searchCategoryNodes(categoryNodes, cat);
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
    activeDay = "";
    activeMonth = monthSelect.value;
    paintBrowse();
    saveHomeState();
  });
  photoToggle.addEventListener("click", () => {
    photosOnly = !photosOnly;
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
    // 结构事务会先重映射每个标签的路径，不要用旧的局部状态覆盖它。
    const state = viewStore.home[homeStateKey];
    if (state?.expanded) {
      expanded.clear();
      state.expanded.forEach(name => { if (categoryMap.has(name)) expanded.add(name); });
    }
    if (state && activeCategory && !categoryMap.has(activeCategory)) {
      activeCategory = M.existingCategory(categoryMap, state.category, null);
      ownOnly = !!(activeCategory && state.ownOnly);
    }
    undoMove.hidden = !M.categoryUndoInfo().available;
    if (activeCategory && !categoryMap.has(activeCategory)) {
      activeCategory = M.existingCategory(categoryMap, activeCategory, null);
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
      if (result && result.ok === false) throw new Error(result.error || "分类保存失败");
      if (result !== false) {
        refreshCategorySnapshot();
        paintBrowse();
        if (onSuccess) onSuccess(result);
      }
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

  function goTo(path, options) {
    managedTarget = options?.target || "";
    categorySearch.value = managedTarget;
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
    const input = categoryInput(node.leaf, "本级名称，或完整路径", M.NAME_MAX * M.LEVEL_MAX + M.LEVEL_MAX - 1);
    input.setAttribute("aria-label", "新的分类名称");
    const save = make("button", "mj-small-action", "保存");
    save.type = "submit";
    const cancel = make("button", "mj-small-action", "取消");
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
    manageRendered = true;
    categoryManager.replaceChildren();
    const map = categoryMap;
    const query = M.categorySearchKey(categorySearch.value);
    const up = browse ? M.parentOf(browse) : "";
    const self = browse ? map.get(browse) : null;

    const bar = make("div", "mj-category-bar");
    if (browse) {
      const back = make("button", "mj-small-action mj-category-back", "‹ " + (up ? M.leafOf(up) : "顶层"));
      back.type = "button";
      back.title = "返回上一层";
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
    crumbText.title = browse || "全部分类";
    bar.appendChild(crumbText);

    if (self && !managedTarget) {
      const selfCount = make("span", "mj-category-bar-count", self.total + " 篇");
      selfCount.title = "本级 " + self.own + " 篇，含子分类共 " + self.total + " 篇";
      bar.appendChild(selfCount);
      const renameSelf = make("button", "mj-small-action", "改名");
      renameSelf.type = "button";
      renameSelf.title = "改「" + self.label + "」的名称";
      renameSelf.addEventListener("click", () => goTo(M.parentOf(browse), { edit: browse }));
      const removeSelf = make("button", "mj-small-action is-danger", "删除");
      removeSelf.type = "button";
      removeSelf.title = "删除「" + self.label + "」及其全部子分类";
      removeSelf.addEventListener("click", () => runCategoryAction(
        () => M.removeCategory(browse, M.allPages()), () => goTo(up)
      ));
      bar.append(renameSelf, removeSelf);
    }
    categoryManager.appendChild(bar);

    const list = make("div", "mj-category-manage-list");
    const kids = [];
    map.forEach(node => {
      if (managedTarget ? node.name === managedTarget :
          query ? M.categorySearchKey(node.name).includes(query) : (node.parent || "") === browse) kids.push(node);
    });
    kids.sort((a, b) => (a.name === M.HOLE ? 1 : 0) - (b.name === M.HOLE ? 1 : 0));

    if (query && !managedTarget) list.appendChild(make("div", "mj-category-empty", kids.length ? "找到 " + kids.length + " 个分类" : "没有匹配的分类，试试其他关键词。"));
    if (!kids.length && !query) {
      list.appendChild(make("div", "mj-category-empty", browse ? "本级暂无子分类" : "还没有分类"));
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
        const enter = make("button", "mj-category-enter", "›");
        enter.type = "button";
        enter.title = "进入「" + node.label + "」，看它的子分类";
        enter.addEventListener("click", () => goTo(category));
        item.appendChild(enter);
      }

      const count = make("span", "mj-category-manage-count", node.total + " 篇");
      count.title = "本级 " + node.own + " 篇，含子分类共 " + node.total + " 篇";
      item.appendChild(count);

      if (category !== M.HOLE) {
        const actions = make("div", "mj-category-manage-actions");
        const addChild = make("button", "mj-small-action", "子类");
        addChild.type = "button";
        addChild.title = "进入「" + node.label + "」并新建子分类";
        if (M.depthOf(category) >= M.LEVEL_MAX) {
          addChild.disabled = true;
          addChild.title = "已达到 " + M.LEVEL_MAX + " 级上限";
        }
        addChild.addEventListener("click", () => goTo(category, { focusNew: true }));
        const rename = make("button", "mj-small-action", "改名");
        rename.type = "button";
        rename.title = "改「" + node.label + "」的名字";
        rename.addEventListener("click", () => goTo(M.parentOf(category), { edit: category }));
        const remove = make("button", "mj-small-action is-danger", "删除");
        remove.type = "button";
        remove.title = "删除「" + node.label + "」及其全部子分类";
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
      browse ? "在「" + M.leafOf(browse) + "」下新建分类" : "新分类名称（可用 父/子 建多级）",
      M.NAME_MAX * M.LEVEL_MAX + M.LEVEL_MAX - 1
    );
    const add = make("button", "mj-action", "添加");
    add.type = "submit";
    addForm.append(input, add);
    addForm.addEventListener("submit", async event => {
      event.preventDefault();
      await runCategoryAction(
        () => M.addCategory(input.value, M.allPages(), browse || undefined), () => goTo(browse)
      );
    });
    categoryManager.insertBefore(addForm, list);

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

  function updateLayout(width) {
    if (width <= 0) return; // 后台标签暂时无宽度，不改变交互状态。
    const next = width >= 760;
    if (wide === next) return;
    wide = next;
    container.classList.toggle("mj-wide", wide);
    // 旋转或拖窄分栏时保留正在编辑的表单和焦点，不重建管理面板。
    if (!wide && (manageOpen || drawer.contains(document.activeElement))) drawerOpen = true;
    syncDrawer();
    paintChips();
    paintActiveBar();
  }
  drawer.classList.toggle("is-managing", manageOpen);
  container.classList.remove("mj-wide");
  paintBrowse(initialBatch);
  updateLayout(container.clientWidth);
  if (window.ResizeObserver && dv.component?.register) {
    const observer = new window.ResizeObserver(([entry]) => updateLayout(entry.contentRect.width));
    observer.observe(container);
    dv.component.register(() => observer.disconnect());
  }
  // 当地午夜换日；系统休眠或移动端暂停计时器后，在恢复时补刷新。
  if (dv.component?.register) {
    let timer, disposed = false;
    const checkDate = () => {
      if (disposed) return;
      window.clearTimeout(timer);
      if (M.isoDate(M.date("today")) !== today) {
        disposed = true;
        const leaf = app.workspace?.getLeavesOfType("markdown").find(l => l.view.containerEl.contains(container));
        if (leaf?.view.getMode() === "preview" && leaf.view.previewMode?.rerender) leaf.view.previewMode.rerender(true);
        else M.refresh();
        return;
      }
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = window.setTimeout(checkDate, midnight - now + 500);
    };
    window.addEventListener("focus", checkDate);
    document.addEventListener("visibilitychange", checkDate);
    dv.component.register(() => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener("focus", checkDate);
      document.removeEventListener("visibilitychange", checkDate);
    });
    checkDate();
  }
  if (manageOpen) renderCategoryManager();
  saveHomeState();

  /* 旧版分类页延后至首屏绘制后安全升级，保留用户正文与其他属性。 */
  const hubTimer = window.setTimeout(() => {
    categoryList.forEach(name => {
      const task = M.ensureHub(name);
      if (task && typeof task.catch === "function") {
        task.catch(error => console.error("墨记：分类页更新失败", error));
      }
    });
  }, 80);
  dv.component?.register?.(() => window.clearTimeout(hubTimer));
})();
