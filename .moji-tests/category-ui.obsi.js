(async () => {
  const coreSource = await app.vault.adapter.read("ink notes/脚本/moji-core.js");
  const pickerSource = await app.vault.adapter.read("ink notes/脚本/分类选择器.js");
  const homeSource = await app.vault.adapter.read("ink notes/脚本/首页.js");
  const indexSource = await app.vault.adapter.read("ink notes/脚本/索引.js");
  const hubSource = await app.vault.adapter.read("ink notes/脚本/分类页.js");
  const results = [];
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const tick = () => new Promise(resolve => window.setTimeout(resolve, 0));
  const test = async (name, task) => {
    try { await task(); results.push({ name, ok: true }); }
    catch (error) { results.push({ name, ok: false, error: error.message }); }
  };
  async function fixture() {
    const doc = document.implementation.createHTMLDocument("分类 UI 隔离测试");
    const listeners = new Map();
    const vListeners = new Map();
    const eventApi = map => ({
      addEventListener: (type, fn) => {
        if (!map.has(type)) map.set(type, new Set());
        map.get(type).add(fn);
      },
      removeEventListener: (type, fn) => map.get(type)?.delete(fn)
    });
    const win = {
      confirm: () => true,
      innerWidth: 390, innerHeight: 844,
      setTimeout: window.setTimeout.bind(window), clearTimeout: window.clearTimeout.bind(window),
      visualViewport: { offsetTop: 0, height: 650, ...eventApi(vListeners) },
      ...eventApi(listeners)
    };
    const config = { path: "ink notes/分类配置.md" };
    const diary = { path: "test.md", extension: "md" };
    const names = ["生活", "工作", "工作/AI", "甲/乙/丙/丁", "未分类"];
    const mock = {
      vault: { getAbstractFileByPath: p => p === config.path ? config : p === diary.path ? diary : null },
      metadataCache: { getFileCache: f => ({ frontmatter: f === config ? { categories: names } : { type: "diary", category: "生活" } }) }
    };
    await new Function("app", "dv", "window", "document", coreSource.replace("(async () => {", "return (async () => {"))(mock, {}, win, doc);
    const base = win.__MOJI_CORE__;
    const M = win.__MOJI_CORE__ = {
      ...base, allPages: () => [], ensureHub: async () => null,
      setCategory: async () => true,
      el: (tag, classes, text) => {
        const el = doc.createElement(tag);
        if (classes) el.className = classes;
        if (text !== undefined) el.textContent = text;
        return el;
      },
      link: (path, text, classes) => {
        const link = doc.createElement("a");
        link.textContent = text; link.className = classes || "";
        return link;
      }
    };
    const cleanup = [];
    const render = async (source, component = true, inputArg = undefined) => {
      const host = doc.createElement("div");
      doc.body.appendChild(host);
      const callbacks = [];
      const dv = {
        container: host, current: () => ({ file: { path: "test.md" } }),
        el: tag => { const el = doc.createElement(tag); host.appendChild(el); return el; }
      };
      if (component) dv.component = { register: fn => callbacks.push(fn) };
      const unload = () => { callbacks.forEach(fn => fn()); host.remove(); };
      cleanup.push(unload);
      await new Function("dv", "app", "window", "document", "console", "input", source.replace("(async () => {", "return (async () => {"))(
        dv, mock, win, doc, { error: () => {} }, inputArg
      );
      return { host, unload };
    };
    return {
      M, mock, win, doc, listeners, vListeners, render,
      picker: component => render(pickerSource, component),
      home: () => render(homeSource),
      index: () => render(indexSource),
      hub: inputArg => render(hubSource, true, inputArg),
      cleanup: () => cleanup.forEach(fn => fn())
    };
  }

  await test("日记模板：与首页创建一致，校验文件名并处理跨年周次", async () => {
    const f = await fixture();
    try {
      const template = await app.vault.adapter.read("ink notes/模板/日记模板.md");
      const [, code, tail] = template.match(/^<%\*([\s\S]*?)_%>\s*([\s\S]*)$/);
      const render = new Function("tp", "window", "let tR = '';\n" + code + "\nreturn tR;");
      const fixed = window.moment("2026-12-20T16:09:35");
      const moment = (...args) => args.length ? window.moment(...args) : fixed.clone();
      const build = title => render({file: {title}, date: {now: format => fixed.format(format)}}, {moment}) + tail;
      const dt = app.plugins.plugins.dataview.api.luxon.DateTime;
      for (const [name, expected] of [
        ["2026-12-20-160935-2", "2026-12-20T16:09:35"],
        ["2021-01-01-000000", "2021-01-01T00:00:00"],
        ["2024-02-29", "2024-02-29T16:09:35"],
        ["2026-02-30", "2026-12-20T16:09:35"],
        ["2026-11-05-256100", "2026-11-05T16:09:35"],
        ["2026-11-05-2359599", "2026-11-05T16:09:35"],
        ["2026-11-05-235959", "2026-11-05T23:59:59"],
        ["随笔", "2026-12-20T16:09:35"]
      ]) {
        assert(build(name).trimEnd() === f.M.diaryText(dt.fromISO(expected)).trimEnd(), "模板输出不一致：" + name);
      }
    } finally { f.cleanup(); }
  });

  await test("分类菜单：旋转、键盘遮挡和可视区域偏移不丢失子级", async () => {
    const f = await fixture();
    try {
      const vv = f.win.visualViewport;
      Object.assign(vv, { width: 960, height: 600, offsetLeft: 70, offsetTop: 35 });
      f.win.innerWidth = 1100;
      f.M.showPageMenu({ preventDefault() {}, stopPropagation() {}, clientX: 1, clientY: 1 },
        { category: "工作/AI" }, ["工作","工作/AI","生活"], "category");
      await tick();
      const menu = f.doc.querySelector(".mj-context-menu");
      menu.querySelector('[data-enter="工作"]').click();
      assert(parseFloat(menu.style.left) >= 82, "横向缩放后菜单超出左边界");
      Object.assign(vv, { width: 360, height: 148, offsetLeft: 5, offsetTop: 100 });
      const resize = () => [...f.vListeners.get("resize")].forEach(fn => fn({type:"resize"}));
      resize();
      assert(menu.classList.contains("is-sheet") && f.doc.querySelector(".mj-sheet-backdrop"), "转到窄屏后未切为抽屉");
      assert(parseFloat(menu.style.maxHeight) <= 148 && parseFloat(menu.style.bottom) === 596, "键盘遮挡菜单");
      assert(menu.querySelector('[data-category="工作/AI"].is-current'), "旋转时丢失当前层级");
      Object.assign(vv, { width: 950, height: 500, offsetLeft: 0, offsetTop: 0 });
      resize();
      assert(!menu.classList.contains("is-sheet") && !f.doc.querySelector(".mj-sheet-backdrop"), "切回桌面仍有遮罩");
    } finally { f.M.closeMenu(); f.cleanup(); }
  });

  await test("分类选择器：夹紧到缩放后的横向和纵向可视范围", async () => {
    const f = await fixture();
    try {
      Object.assign(f.win.visualViewport, { width: 220, height: 160, offsetLeft: 90, offsetTop: 55 });
      const v = await f.picker();
      v.host.querySelector(".mj-picker-current").click();
      const panel = f.doc.querySelector(".mj-picker-panel");
      assert(parseFloat(panel.style.left) >= 102 && parseFloat(panel.style.top) >= 67, "面板位于可见区域外");
      assert(parseFloat(panel.style.maxWidth) <= 196 && parseFloat(panel.style.maxHeight) <= 136, "面板未随可视区域缩小");
    } finally { f.cleanup(); }
  });

  await test("独立分栏：索引、批量整理和分类页按笔记宽度排版", async () => {
    const { f } = await indexFixture();
    const frame = document.createElement("div");
    frame.style.cssText = "position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;height:1px;overflow:hidden";
    document.body.appendChild(frame);
    try {
      const index = await f.index();
      index.host.querySelector(".mj-bulk-toggle").click();
      const hub = await f.hub({category:"工作"});
      for (const view of [index, hub]) {
        const clone = view.host.cloneNode(true);
        frame.replaceChildren(clone);
        const row = clone.querySelector(".mj-index-entry");
        row.style.contentVisibility = "visible";
        row.classList.add("has-thumb");
        const image = document.createElement("img");
        image.className = "mj-index-thumb";
        row.appendChild(image);
        for (const width of [320, 390, 520, 768, 1024]) {
          frame.style.width = width + "px";
          assert(clone.scrollWidth <= width + 1, "分栏横向溢出：" + width);
          if (width <= 520) assert(image.offsetWidth <= 56, "窄分栏使用桌面缩略图：" + width);
          if (width >= 768) assert(image.offsetWidth >= 64, "宽分栏未恢复桌面缩略图");
        }
      }
    } finally { frame.remove(); f.cleanup(); }
  });

  await test("分页跨月：同月不重复，重新筛选时重置页码", async () => {
    const f = await fixture();
    try {
      const list = f.doc.createElement("div");
      let count = 0;
      const pager = f.M.createDiaryPager(list, { pageSize: 2, onMore: () => count++ });
      const rows = ["十二月", "十二月", "十二月", "十一月"].map(month => ({month, row: f.doc.createElement("article")}));
      pager.render(rows);
      assert(pager.shown === 2 && list.querySelector(".mj-load-more"), "第一页数量异常");
      list.querySelector(".mj-load-more").click();
      assert(pager.shown === 4 && count === 1 && list.querySelectorAll(".mj-index-month").length === 2, "翻页后月份重复或状态错误");
      pager.render(rows.slice(3));
      assert(pager.shown === 1 && !list.querySelector(".mj-load-more") && list.textContent === "十一月", "筛选后旧页残留");
    } finally { f.cleanup(); }
  });

  await test("本地存储不可用时仍可显示同日摘录", async () => {
    const f = await fixture();
    try {
      f.M.date = () => ({ weekday: 5, toFormat: fmt => fmt === "yyyy-MM" ? "2026-11" : "2026-11-20", minus() { return this; } });
      f.mock.loadLocalStorage = f.mock.saveLocalStorage = () => { throw new Error("storage unavailable"); };
      const note = { path: "随笔.md", basename: "随笔" };
      f.mock.vault.getMarkdownFiles = () => [note];
      f.mock.vault.cachedRead = async () => "依旧可读。";
      const first = await f.home();
      assert(first.host.querySelector(".mj-quote-source")?.title === note.path, "存储异常导致主页加载失败");
      f.mock.vault.getAbstractFileByPath = path => path === note.path ? note : null;
      f.mock.vault.getMarkdownFiles = () => { throw new Error("同日不应重复扫描文件列表"); };
      assert((await f.home()).host.querySelector(".mj-quote-source")?.title === note.path, "当日来源未复用");
    } finally { f.cleanup(); }
  });

  await test("首页从全库正文抽取摘录，跳过系统页，筛选不更换来源", async () => {
    const f = await fixture();
    try {
      f.M.date = () => ({ weekday: 5, toFormat: fmt => fmt === "yyyy-MM" ? "2026-11" : "2026-11-20", minus() { return this; } });
      const note = { path: "读书/海边.md", basename: "海边" };
      f.mock.vault.getMarkdownFiles = () => [note, {path:"ink notes/首页.md"}, {path:"ink notes/模板/日记.md"}, {path:"ink notes/分类/旅行.md"}, {path:"空白.md"}];
      f.mock.vault.cachedRead = async file => file === note ? "沿海散步。第二句话。" : file.path === "空白.md" ? "" : "不应出现。";
      const { host } = await f.home();
      const text = host.querySelector(".mj-moji-quote-text");
      assert(text?.textContent === "沿海散步。" && host.querySelector(".mj-quote-source")?.textContent === "海边", "未显示笔记摘录与来源");
      host.querySelector(".mj-all-diaries").click();
      assert(host.querySelector(".mj-moji-quote-text") === text, "筛选刷新了摘录");
      f.mock.vault.getMarkdownFiles = () => [{path:"空白.md"}];
      assert(!(await f.home()).host.querySelector(".mj-moji-quote"), "无正文时未隐藏摘录");
    } finally { f.cleanup(); }
  });

  await test("每日摘录跨重载保持，换日后换来源，删除后回退", async () => {
    const f = await fixture();
    try {
      let day = "2026-11-20", stored, refreshes = 0;
      f.M.date = () => ({ weekday: 5, toFormat: fmt => fmt === "yyyy-MM" ? day.slice(0, 7) : day, minus() { return this; } });
      f.M.refresh = () => { refreshes++; };
      f.mock.loadLocalStorage = () => stored;
      f.mock.saveLocalStorage = (key, value) => { stored = value; };
      const notes = ["甲","乙"].map(basename => ({ basename, path: basename+".md" }));
      f.mock.vault.getMarkdownFiles = () => notes;
      f.mock.vault.cachedRead = async file => file.basename + "的正文。";
      const v = await f.home();
      const first = stored.path;
      assert(Object.keys(stored).length === 2 && stored.day === day, "只应保存日期和路径");
      v.unload();
      delete f.M.getViewStore().dailyPassage;
      const reopened = await f.home();
      assert(reopened.host.querySelector(".mj-quote-source").title === first, "同日重载改变来源");
      day = "2026-11-21";
      f.doc.dispatchEvent(new Event("visibilitychange"));
      assert(refreshes === 1, "换日恢复时应只刷新一次");
      reopened.unload();
      const next = await f.home();
      assert(stored.day === day && stored.path !== first, "换日未更换来源");
      next.unload();
      f.mock.vault.getMarkdownFiles = () => notes.filter(n => n.path === first);
      await f.home();
      assert(stored.path === first, "来源被删除后未重新选取");
    } finally { f.cleanup(); }
  });

  await test("首页窄屏、平板及桌面：内容不溢出，旋转不打断分类编辑", async () => {
    const {f, pages} = await indexFixture();
    const frame = document.createElement("div");
    frame.style.cssText = "position:fixed;top:0;left:0;height:1px;visibility:hidden;pointer-events:none;overflow:hidden";
    document.body.appendChild(frame);
    try {
      let resize;
      f.win.ResizeObserver = class {
        constructor(cb) { resize = width => cb([{contentRect:{width}}]); }
        observe() {}
        disconnect() {}
      };
      f.M.allPages = () => pages.slice(0, 2);
      f.M.date = v => ({weekday: 5, toFormat: fmt => fmt === "yyyy-MM" ? "2026-11" : (v === "today" ? "2026-11-20" : "2026-11-28"), minus() {return this;}});
      const {host} = await f.home();
      frame.appendChild(host);
      const q = sel => host.querySelector(sel);
      const drawer = q(".mj-moji-drawer");
      for (const w of [320, 375, 430, 600, 759, 760, 834, 1024, 1366]) {
        frame.style.width = w + "px";
        resize(w);
        if (drawer.hidden) q(".mj-moji-menu-btn").click();
        if (q(".mj-day-grid").hidden) q(".mj-open-calendar").click();
        assert(host.scrollWidth <= w + 1 && drawer.scrollWidth <= drawer.clientWidth + 1, "导航横向溢出：" + w);
        if (w < 760) q(".mj-moji-drawer-close").click();
      }
      q(".mj-create-category").click();
      const input = q(".mj-category-add input");
      input.value = "旅行手札";
      frame.style.width = "320px";
      resize(320);
      assert(!drawer.hidden && input.value === "旅行手札", "收窄分栏后编辑被隐藏");
      assert(drawer.scrollWidth <= drawer.clientWidth + 1, "分类管理横向溢出");
    } finally { frame.remove(); f.cleanup(); }
  });

  await test("宽屏：展开、四层筛选、分支管理与切回窄屏", async () => {
    const f = await fixture();
    try {
      let resize, stopped = false;
      f.win.ResizeObserver = class {
        constructor(cb) { resize = width => cb([{ contentRect: { width } }]); }
        observe() {}
        disconnect() { stopped = true; }
      };
      f.M.date = () => ({ weekday: 5, toFormat: fmt => fmt === "yyyy-MM" ? "2026-11" : "2026-11-20", minus() { return this; } });
      const v = await f.home();
      const q = sel => v.host.querySelector(sel);
      resize(940);
      assert(!q(".mj-moji-drawer").hidden, "桌面未展开侧栏");
      for (const path of ["甲", "甲/乙", "甲/乙/丙"]) q('[data-branch="' + path + '"]').click();
      q('.mj-filter-chip[data-category="甲/乙/丙/丁"]').click();
      assert(q('.mj-filter-chip.is-active')?.dataset.category === "甲/乙/丙/丁", "末级选中态丢失");
      assert(!q(".mj-moji-active-children"), "桌面不应重复展示子级");
      q('[data-manage="甲/乙/丙/丁"]').click();
      assert(!q(".mj-home-manage").hidden && q(".mj-category-manage-actions .is-danger"), "管理未直达分类");
      q(".mj-home-manage-close").click();
      q('[data-manage="工作"]').click();
      assert(v.host.querySelectorAll(".mj-category-manage-item").length === 1, "操作菜单混入同名前缀分类");
      q(".mj-home-manage-close").click();
      q('[data-branch="甲"]').click();
      assert(!q('[data-branch="甲/乙"]'), "未折叠分支");
      resize(380);
      assert(q(".mj-moji-drawer").hidden, "窄屏应恢复抽屉");
      v.unload();
      assert(stopped, "观察器未释放");
    } finally { f.cleanup(); }
  });

  await test("日历按日筛选、清除及分类快捷入口", async () => {
    const f = await fixture();
    try {
      f.M.date = v => ({ weekday: 5, toFormat: fmt => fmt === "yyyy-MM" ? "2026-11" : fmt === "dd" ? "20" : (v && v !== "today" ? v : "2026-11-20"), minus() { return this; } });
      const sample = ["2026-11-10","2026-11-15"].map((date,i) => ({date, category:"工作/AI", file:{name:"随笔"+i,path:"entry"+i+".md"}}));
      f.M.allPages = () => sample;
      f.M.resolveImage = () => null;
      let undone = 0;
      f.M.categoryUndoInfo = () => ({available: !undone, target: "工作/AI", count: 2});
      f.M.undoLastCategoryChange = async () => { undone++; };
      let opened = "";
      f.mock.vault.getConfig = () => "local";
      f.mock.commands = { executeCommandById: id => { opened = id; return true; } };
      const v = await f.home(), q = sel => v.host.querySelector(sel);
      q(".mj-moji-menu-btn").click();
      q(".mj-open-calendar").click();
      q('[data-day="2026-11-10"]').click();
      assert(v.host.querySelectorAll(".mj-moji-card").length === 1, "日期筛选未生效");
      q(".mj-card-category").click();
      await tick();
      const picker = f.doc.querySelector(".mj-context-menu.is-category-view");
      assert(picker && !picker.querySelector('[data-action="delete"]'), "未直达移动分类");
      picker.querySelector('[data-enter="工作"]').click();
      assert(picker.querySelector('[data-category="工作/AI"].is-current'), "没有标出当前分类");
      f.doc.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      q(".mj-moji-menu-btn").click();
      q(".mj-open-trash").click();
      assert(opened === "workspace:show-trash", "本地回收站入口错误");
      f.win.confirm = () => false;
      q(".mj-undo-move").click(); await tick();
      assert(!undone, "取消仍然撤销了归类");
      f.win.confirm = () => true;
      q(".mj-undo-move").click(); await tick();
      assert(undone === 1 && q(".mj-undo-move").hidden, "没有撤销或未更新入口");
      q(".mj-all-diaries").click();
      assert(v.host.querySelectorAll(".mj-moji-card").length === 2, "全部日记未恢复");
    } finally { f.cleanup(); }
  });

  await test("选择器匹配带空格的完整路径", async () => {
    const f = await fixture();
    try {
      const view = await f.picker();
      view.host.querySelector(".mj-picker-current").click();
      const input = f.doc.querySelector(".mj-category-search");
      input.value = " 工作 / ai "; input.dispatchEvent(new Event("input"));
      assert(f.doc.querySelectorAll(".mj-picker-node").length === 1, "未匹配展示路径");
    } finally { f.cleanup(); }
  });
  await test("窗口或键盘视口变化时保留选择器", async () => {
    const f = await fixture();
    try {
      const view = await f.picker();
      view.host.querySelector(".mj-picker-current").click();
      f.win.visualViewport.height = 260;
      [...f.listeners.get("resize")].forEach(fn => fn({ type: "resize" }));
      const panel = f.doc.querySelector(".mj-picker-panel");
      assert(panel && !panel.hidden, "resize 意外关闭面板");
      assert(parseFloat(panel.style.maxHeight) <= 236, "面板超出可用视口");
    } finally { f.cleanup(); }
  });
  await test("Escape 关闭选择器", async () => {
    const f = await fixture();
    try {
      const view = await f.picker();
      view.host.querySelector(".mj-picker-current").click();
      f.doc.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      assert(!f.doc.querySelector(".mj-picker-panel"), "Escape 未关闭");
    } finally { f.cleanup(); }
  });
  await test("组件销毁清理面板和窗口监听", async () => {
    const f = await fixture();
    const view = await f.picker();
    view.host.querySelector(".mj-picker-current").click();
    view.unload();
    assert(!f.doc.querySelector(".mj-picker-panel"), "残留面板");
    assert([...f.listeners.values(), ...f.vListeners.values()].every(set => !set.size), "残留监听");
  });
  await test("再次渲染不会累加已打开面板的监听", async () => {
    const f = await fixture();
    try {
      const a = await f.picker(); a.host.querySelector(".mj-picker-current").click();
      const b = await f.picker(); b.host.querySelector(".mj-picker-current").click();
      assert(f.listeners.get("resize").size === 1, "监听重复注册");
      assert(f.doc.querySelectorAll(".mj-picker-panel").length === 1, "面板重复");
    } finally { f.cleanup(); }
  });
  await test("无组件 API 时移除视图也会清理", async () => {
    const f = await fixture();
    const view = await f.picker(false);
    view.host.querySelector(".mj-picker-current").click();
    view.host.remove(); await tick();
    assert(!f.doc.querySelector(".mj-picker-panel"), "回退清理未生效");
    assert([...f.listeners.values()].every(set => !set.size), "回退清理残留监听");
  });
  await test("首页保存失败可见、保留输入且防止重复提交", async () => {
    const f = await fixture();
    try {
      const day = { weekday: 6, toFormat: fmt => fmt === "yyyy-MM" ? "2026-11" : "2026-11-28", minus() { return this; } };
      f.M.date = () => day; f.M.isoDate = () => "2026-11-28";
      let finish;
      let writes = 0;
      f.M.addCategory = () => { writes++; return new Promise(resolve => { finish = resolve; }); };
      const view = await f.home();
      assert(view.host.querySelector(".mj-moji-drawer").hidden, "首页抽屉默认应收起以保持纯浏览");
      assert(view.host.querySelector(".mj-home-manage").hidden, "首页分类管理默认应收起");
      view.host.querySelector(".mj-moji-menu-btn").click();
      view.host.querySelector(".mj-home-manage-toggle").click();
      assert(!view.host.querySelector(".mj-home-manage").hidden, "点击管理分类未展开面板");
      const form = view.host.querySelector(".mj-category-add");
      form.querySelector("input").value = "保留草稿";
      form.dispatchEvent(new Event("submit", { cancelable: true }));
      form.dispatchEvent(new Event("submit", { cancelable: true }));
      assert(writes === 1, "重复提交");
      assert(form.querySelector("button").disabled, "未禁用保存按钮");
      finish({ ok: false, error: "测试配置写入失败" }); await tick();
      assert(view.host.querySelector(".mj-category-error")?.textContent.includes("配置写入失败"), "错误不可见");
      assert(form.querySelector("input").value === "保留草稿", "失败后丢失输入");
      assert(!form.querySelector("button").disabled, "失败后控件未恢复");
    } finally { f.cleanup(); }
  });
  await test("首页与选择器共用路径搜索规则", async () => {
    const f = await fixture();
    try {
      const day = { weekday: 6, toFormat: () => "2026-11-28", minus() { return this; } };
      f.M.date = () => day; f.M.isoDate = () => "2026-11-28";
      const view = await f.home();
      view.host.querySelector(".mj-moji-menu-btn").click();
      view.host.querySelector(".mj-home-manage-toggle").click();
      const input = view.host.querySelector(".mj-category-search");
      input.value = "工作 / ai"; input.dispatchEvent(new Event("input"));
      assert(view.host.querySelectorAll(".mj-category-manage-name").length === 1, "首页路径搜索失败");
      input.value = "甲/乙/丙/丁"; input.dispatchEvent(new Event("input"));
      assert([...view.host.querySelectorAll("button")].some(b => b.textContent === "子类" && b.disabled), "四级分类仍可继续新建");
    } finally { f.cleanup(); }
  });

  await test("最近与常用分类可以直接选择父分类", async () => {
    const f = await fixture();
    try {
      f.M.quickCategories = () => ({ recent: ["工作"], frequent: ["生活"] });
      let chosen = "";
      f.M.setCategory = async (file, target) => { chosen = target; return true; };
      const view = await f.picker();
      view.host.querySelector(".mj-picker-current").click();
      const buttons = f.doc.querySelectorAll(".mj-picker-quick button");
      assert(buttons.length === 2, "缺少快捷分类");
      buttons[0].click(); await tick();
      assert(chosen === "工作", "快捷父分类未直接选中");
    } finally { f.cleanup(); }
  });

  async function indexFixture() {
    const f = await fixture();
    const pages = Array.from({ length: 50 }, (_, i) => ({
      type: "diary", date: "2026-11-28", category: i < 25 ? "工作" : "生活",
      file: { path: "test-" + i + ".md", name: "日记" + i }
    }));
    const lookup = f.mock.vault.getAbstractFileByPath;
    f.mock.vault.getAbstractFileByPath = path => /^test-\d+\.md$/.test(path) ? { path, extension: "md" } : lookup(path);
    f.mock.vault.cachedRead = async () => "测试正文";
    f.M.allPages = () => pages;
    f.M.cachedExcerpt = async () => "测试正文";
    f.M.date = () => ({ weekday: 6, toFormat: fmt => fmt === "dd" ? "28" : "2026-11-28" });
    return { f, pages };
  }

  function chooseBulkTarget(host, path) {
    const legacy = host.querySelector("select.mj-bulk-target");
    if (legacy) {
      legacy.value = path; legacy.dispatchEvent(new Event("change"));
      return;
    }
    const parts = path.split("/");
    parts.forEach((part, depth) => {
      const select = host.querySelector('.mj-bulk-target-level[data-depth="' + depth + '"]');
      assert(select, "缺少第 " + (depth + 1) + " 级选择器");
      select.value = parts.slice(0, depth + 1).join("/");
      select.dispatchEvent(new Event("change"));
    });
  }

  await test("批量归类先预览确认，当前筛选全选包含未展开的日记", async () => {
    const { f } = await indexFixture();
    try {
      let calls = 0;
      let selected = [];
      f.M.batchSetCategory = async (items, target) => { calls++; selected = items; return { changed: items.length }; };
      const view = await f.index();
      view.host.querySelector(".mj-bulk-toggle").click();
      view.host.querySelector(".mj-bulk-select-visible").click();
      chooseBulkTarget(view.host, "生活");
      view.host.querySelector(".mj-bulk-preview-button").click();
      assert(calls === 0, "预览阶段已经写入");
      assert(view.host.querySelector(".mj-bulk-preview").textContent.includes("50"), "全选未包含分页外的日记");
      view.host.querySelector(".mj-bulk-confirm").click(); await tick();
      assert(calls === 1 && selected.length === 50, "确认后的批量参数不正确");
    } finally { f.cleanup(); }
  });

  await test("切换筛选保留选择，改变目标后旧预览作废", async () => {
    const { f } = await indexFixture();
    try {
      f.M.batchSetCategory = async () => { throw new Error("不应执行写入"); };
      const view = await f.index();
      view.host.querySelector(".mj-bulk-toggle").click();
      const box = view.host.querySelector(".mj-entry-checkbox");
      box.checked = true; box.dispatchEvent(new Event("change"));
      view.host.querySelector('.mj-filter-chip[data-category="生活"]').click();
      view.host.querySelector(".mj-bulk-select-visible").click();
      assert(view.host.querySelector(".mj-bulk-selection-status").textContent.includes("26"), "筛选丢失先前选择");
      chooseBulkTarget(view.host, "工作");
      view.host.querySelector(".mj-bulk-preview-button").click();
      chooseBulkTarget(view.host, "生活");
      assert(view.host.querySelector(".mj-bulk-preview").hidden, "更换目标后仍可确认旧预览");
    } finally { f.cleanup(); }
  });

  await test("索引提供独立的上次归类撤销入口", async () => {
    const { f } = await indexFixture();
    try {
      let calls = 0;
      f.M.categoryUndoInfo = () => ({ available: true, count: 2, target: "工作" });
      f.M.undoLastCategoryChange = async () => { calls++; return { changed: 2 }; };
      const view = await f.index();
      view.host.querySelector(".mj-category-undo").click(); await tick();
      assert(calls === 1, "撤销入口未调用撤销");
    } finally { f.cleanup(); }
  });
  await test("批量目标每层只列直属子分类，且可停在父分类", async () => {
    const { f } = await indexFixture();
    try {
      const view = await f.index();
      view.host.querySelector(".mj-bulk-toggle").click();
      view.host.querySelector(".mj-bulk-select-visible").click();
      const root = view.host.querySelector(".mj-bulk-target-level") || view.host.querySelector(".mj-bulk-target");
      const options = [...root.options].map(option => option.value);
      assert(options.includes("工作") && !options.includes("工作/AI"), "一级选项混入子分类");
      chooseBulkTarget(view.host, "工作");
      const child = view.host.querySelector('.mj-bulk-target-level[data-depth="1"]');
      assert(child && [...child.options].some(option => option.value === "工作/AI"), "未展开直属子分类");
      assert(![...child.options].some(option => option.value === "生活"), "混入其他父级的分类");
      view.host.querySelector(".mj-bulk-preview-button").click();
      assert(view.host.querySelector(".mj-bulk-preview strong").textContent.includes("「工作」"), "不能直接归入父分类");
      chooseBulkTarget(view.host, "工作/AI");
      assert(view.host.querySelector(".mj-bulk-preview").hidden, "选子类后旧预览未清除");
      view.host.querySelector(".mj-bulk-preview-button").click();
      assert(view.host.querySelector(".mj-bulk-preview strong").textContent.includes("工作 / AI"), "子分类路径丢失");
    } finally { f.cleanup(); }
  });
  await test("四级选择、切换父级和清空目标不会保留旧下级", async () => {
    const { f } = await indexFixture();
    try {
      const view = await f.index();
      view.host.querySelector(".mj-bulk-toggle").click();
      view.host.querySelector(".mj-bulk-select-visible").click();
      chooseBulkTarget(view.host, "甲/乙/丙/丁");
      assert(view.host.querySelectorAll(".mj-bulk-target-level").length === 4, "四级路径未逐层展示");
      view.host.querySelector(".mj-bulk-preview-button").click();
      chooseBulkTarget(view.host, "生活");
      assert(view.host.querySelectorAll(".mj-bulk-target-level").length === 1, "切换父分类后仍残留旧下级");
      assert(view.host.querySelector(".mj-bulk-preview").hidden, "切换父级后仍可确认旧目标");
      const root = view.host.querySelector(".mj-bulk-target-level");
      root.value = ""; root.dispatchEvent(new Event("change"));
      assert(view.host.querySelector(".mj-bulk-preview-button").disabled, "清空目标后仍可移动");
      assert(view.host.querySelector(".mj-bulk-selection-status").textContent.includes("50"), "换目标时丢失所选日记");
    } finally { f.cleanup(); }
  });
  await test("索引逐级浏览、进入分类自动收起父级与面包屑返回", async () => {
    const { f } = await indexFixture();
    try {
      const { host } = await f.index();
      const chip = name => host.querySelector('.mj-filter-chip[data-category="' + name + '"]');
      assert(!host.querySelector(".mj-filter-top").hidden, "顶层应显示分类查看栏");
      assert(host.querySelector(".mj-filter-nav").hidden, "顶层未收起路径导航栏");
      assert(chip("工作") && !chip("工作/AI"), "顶层混入子分类");
      chip("生活").click();
      assert(!host.querySelector(".mj-filter-nav").hidden, "筛选后未显示路径导航栏");
      assert(host.querySelector(".mj-filter-top").hidden, "进入分类后未隐藏顶部栏");
      assert(host.querySelector(".mj-filter-chips").hidden, "进入无子分类的末级后未收起父级与同级标签");
      assert(host.querySelector(".mj-index-foot").textContent.includes("25"), "页脚未同步当前筛选篇数");
      host.querySelector(".mj-filter-back").click();
      assert(host.querySelector(".mj-filter-nav").hidden && !host.querySelector(".mj-filter-top").hidden, "点返回上级未退回顶层");
      chip("工作").click();
      assert(host.querySelector(".mj-filter-top").hidden, "进入父分类后未隐藏顶部栏");
      assert(!host.querySelector(".mj-filter-chips").hidden, "父分类应展示直属子分类");
      assert(chip("工作/AI") && !chip("生活"), "未仅列出当前层的直属子分类");
      assert(host.querySelectorAll(".mj-index-entry").length === 25, "父分类未保留本级日记");
      assert(host.querySelector('.mj-filter-path-step[aria-current="page"]').textContent === "工作", "路径未标记当前位置");
      assert(host.querySelector(".mj-filter-hub-link"), "缺少打开分类页入口");
      chip("工作/AI").click();
      assert(host.querySelector(".mj-filter-chips").hidden, "进入末级子分类后未隐藏分类标签区");
      assert(host.querySelector('.mj-filter-path-step[aria-current="page"]').textContent === "AI", "路径未标记当前子分类");
      host.querySelector(".mj-filter-back").click();
      assert(host.querySelector('.mj-filter-path-step[aria-current="page"]').textContent === "工作", "返回上级按钮未回到父级");
      assert(!host.querySelector(".mj-filter-chips").hidden && chip("工作/AI"), "返回父级后未恢复直属子分类列表");
      host.querySelector('.mj-filter-path-step[data-category=""]').click();
      assert(!host.querySelector(".mj-filter-top").hidden && chip("生活") && !chip("工作/AI"), "无法返回全部分类");
      assert(host.querySelectorAll(".mj-index-entry").length === 40, "返回全部未恢复分页");
      assert(host.querySelector(".mj-index-foot").textContent === "共 50 篇日记", "返回全部未恢复总篇数页脚");
    } finally { f.cleanup(); }
  });
  await test("父分类支持含子分类与仅本级切换并联动批量选择", async () => {
    const { f } = await indexFixture();
    try {
      const pages = [
        ...Array.from({ length: 3 }, (_, i) => ({
          type: "diary", date: "2026-11-28", category: "工作",
          file: { path: "test-" + i + ".md", name: "工作本级" + i }
        })),
        ...Array.from({ length: 4 }, (_, i) => ({
          type: "diary", date: "2026-11-28", category: "工作/AI",
          file: { path: "test-" + (i + 3) + ".md", name: "工作子级" + i }
        })),
        { type: "diary", date: "2026-11-28", category: "生活", file: { path: "test-7.md", name: "生活0" } }
      ];
      f.M.allPages = () => pages;
      const { host } = await f.index();
      host.querySelector('.mj-filter-chip[data-category="工作"]').click();
      assert(host.querySelectorAll(".mj-index-entry").length === 7, "默认应包含子分类日记");
      const ownBtn = host.querySelector('.mj-filter-scope-btn[data-scope="own"]');
      assert(ownBtn && ownBtn.textContent.includes("3"), "父分类缺少仅本级切换或计数错误");
      ownBtn.click();
      assert(host.querySelectorAll(".mj-index-entry").length === 3, "切换仅本级后仍混入子分类日记");
      assert(host.querySelector(".mj-index-foot").textContent.includes("仅本级 3 篇"), "页脚未反映仅本级筛选");
      host.querySelector(".mj-bulk-toggle").click();
      host.querySelector(".mj-bulk-select-visible").click();
      assert(host.querySelector(".mj-bulk-selection-status").textContent.includes("已选 3 篇"), "批量全选未按仅本级范围生效");
      host.querySelector('.mj-filter-chip[data-category="工作/AI"]').click();
      assert(!host.querySelector(".mj-filter-scope"), "末级分类不应展示范围切换");
      assert(host.querySelectorAll(".mj-index-entry").length === 4, "进入子分类后未重置范围状态");
    } finally { f.cleanup(); }
  });
  await test("索引分类全局路径搜索、键盘直选、Esc清空和当前高亮", async () => {
    const { f } = await indexFixture();
    try {
      const { host } = await f.index();
      const search = host.querySelector(".mj-filter-search");
      assert(search, "缺少分类搜索");
      search.value = " 工作 / ai "; search.dispatchEvent(new Event("input"));
      const result = host.querySelectorAll(".mj-filter-chip");
      assert(result.length === 1 && result[0].textContent.includes("工作 / AI"), "未匹配完整路径或结果路径不清晰");
      assert(host.querySelectorAll(".mj-index-entry").length === 40, "仅搜索分类就改变了日记筛选");
      search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      assert(search.value === "", "回车选中结果后未退出搜索");
      assert(host.querySelector(".mj-filter-top").hidden, "选中分类后未自动收起搜索栏");
      assert(host.querySelectorAll(".mj-filter-path-step").length === 3, "搜索后路径不完整");
      host.querySelector(".mj-filter-search-toggle").click();
      assert(!host.querySelector(".mj-filter-top").hidden, "点击搜索按钮未展开搜索栏");
      search.value = "AI"; search.dispatchEvent(new Event("input"));
      assert(host.querySelector('.mj-filter-chip[data-category="工作/AI"]').classList.contains("is-active"), "搜索结果未标记当前已选分类");
      search.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      assert(search.value === "" && host.querySelector('.mj-filter-path-step[aria-current="page"]').textContent === "AI", "Esc 清空搜索丢失当前位置");
      search.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      assert(host.querySelector(".mj-filter-top").hidden, "空搜索按 Esc 未收起搜索栏");
      host.querySelector(".mj-filter-search-toggle").click();
      search.value = "不存在"; search.dispatchEvent(new Event("input"));
      assert(host.querySelector(".mj-filter-empty").textContent.includes("没有匹配"), "无搜索结果缺少提示");
      host.querySelector(".mj-filter-clear").click();
      assert(search.value === "" && host.querySelector('.mj-filter-path-step[aria-current="page"]').textContent === "AI", "清除搜索丢失当前位置");
    } finally { f.cleanup(); }
  });
  await test("索引进入子分类后重新渲染/返回保持子分类、范围与分页", async () => {
    const { f } = await indexFixture();
    try {
      const pages = [
        ...Array.from({ length: 3 }, (_, i) => ({
          type: "diary", date: "2026-11-28", category: "工作",
          file: { path: "test-" + i + ".md", name: "工作本级" + i }
        })),
        ...Array.from({ length: 45 }, (_, i) => ({
          type: "diary", date: "2026-11-28", category: "工作/AI",
          file: { path: "test-" + (i + 3) + ".md", name: "工作子级" + i }
        }))
      ];
      f.M.allPages = () => pages;
      const first = await f.index();
      first.host.querySelector('.mj-filter-chip[data-category="工作"]').click();
      first.host.querySelector('.mj-filter-chip[data-category="工作/AI"]').click();
      first.host.querySelector(".mj-load-more").click();
      assert(first.host.querySelectorAll(".mj-index-entry").length === 45, "未能展开子分类分页");
      first.unload();

      const returned = await f.index();
      assert(returned.host.querySelector('.mj-filter-path-step[aria-current="page"]')?.textContent === "AI", "返回后未保持在子分类");
      assert(returned.host.querySelector(".mj-filter-top").hidden && returned.host.querySelector(".mj-filter-chips").hidden, "返回末级子分类后未保持精简收起状态");
      assert(returned.host.querySelectorAll(".mj-index-entry").length === 45, "返回后未保持子分类筛选与分页");

      returned.host.querySelector(".mj-filter-back").click();
      returned.host.querySelector('.mj-filter-scope-btn[data-scope="own"]').click();
      returned.unload();

      const ownReturned = await f.index();
      assert(ownReturned.host.querySelector('.mj-filter-path-step[aria-current="page"]')?.textContent === "工作", "返回后未保持在父分类");
      assert(ownReturned.host.querySelector('.mj-filter-scope-btn[data-scope="own"]')?.classList.contains("is-active"), "返回后未保持仅本级状态");
      assert(ownReturned.host.querySelectorAll(".mj-index-entry").length === 3, "返回后仅本级列表数量异常");

      ownReturned.host.querySelector('.mj-filter-chip[data-category="工作/AI"]').click();
      ownReturned.unload();
      f.mock.metadataCache.getFileCache = file => ({ frontmatter: file.path === "ink notes/分类配置.md" ? { categories: ["生活", "工作", "未分类"] } : { type: "diary", category: "工作" } });
      f.M.allPages = () => pages.slice(0, 3);
      const fallback = await f.index();
      assert(fallback.host.querySelector('.mj-filter-path-step[aria-current="page"]')?.textContent === "工作", "子分类被删除后未回退到父分类");
    } finally { f.cleanup(); }
  });
  await test("首页默认纯浏览：居中日期、卡片流、抽屉检索/分类/月份/含图筛选与返回记忆", async () => {
    const { f } = await indexFixture();
    try {
      const makeDay = (y, m, d) => ({
        year: y,
        month: m,
        weekday: 6,
        toFormat: fmt => fmt === "yyyy-MM"
          ? y + "-" + String(m).padStart(2, "0")
          : fmt === "dd"
            ? String(d).padStart(2, "0")
            : fmt === "d"
              ? String(d)
              : y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0"),
        minus: ({ days = 1 } = {}) => makeDay(y, m, d - days)
      });
      const richPages = [
        ...Array.from({ length: 22 }, (_, i) => ({
          type: "diary", date: "2026-11-28", time: "14:51:09", category: "工作",
          file: { path: "work-" + i + ".md", name: "工作" + i, raw: "工作正文第" + i + "篇" }
        })),
        {
          type: "diary", date: "2026-11-27", time: "09:05:12", category: "工作/AI",
          file: { path: "ai-0.md", name: "ai0", raw: "探索智能笔记![[cover.png]]" }
        },
        ...Array.from({ length: 22 }, (_, i) => ({
          type: "diary", date: "2026-10-08", time: "08:22:00", category: "生活",
          file: { path: "life-" + i + ".md", name: "生活" + i, raw: "十月生活随笔" + i }
        }))
      ];
      const lookup = f.mock.vault.getAbstractFileByPath;
      f.mock.vault.getAbstractFileByPath = path => richPages.find(p => p.file.path === path)?.file || lookup(path);
      f.mock.vault.cachedRead = async file => file.raw;
      f.M.allPages = () => richPages;
      f.M.resolveImage = () => null;
      f.M.date = value => {
        if (value === "today") return makeDay(2026, 12, 20);
        const parts = String(value || "2026-11-28").split("-").map(Number);
        return makeDay(parts[0] || 2026, parts[1] || 11, parts[2] || 28);
      };
      f.M.isoDate = d => d.toFormat("yyyy-MM-dd");

      const home1 = await f.home();
      assert(home1.host.querySelector(".mj-moji-day")?.textContent === "20", "首页未渲染居中大日期");
      assert(home1.host.querySelector(".mj-moji-subdate")?.textContent.includes("十二月"), "首页未渲染中文月份与星期");
      assert(home1.host.querySelector(".mj-moji-drawer").hidden, "首页抽屉默认应收起");
      assert(home1.host.querySelector(".mj-moji-active-bar").hidden, "无筛选时不应展示活跃筛选条");
      assert(home1.host.querySelectorAll(".mj-moji-card").length === 40, "首页应默认分页展示 40 篇日记");
      assert(home1.host.querySelector(".mj-moji-card-time")?.textContent === "14:51", "卡片左侧时间应精简为 HH:mm");
      home1.host.querySelector(".mj-load-more").click();
      assert(home1.host.querySelectorAll(".mj-moji-card").length === 45, "首页应可直接展开全部日记");

      const topBtns = [...home1.host.querySelectorAll(".mj-moji-topbar .mj-moji-icon-btn")];
      assert(topBtns[0]?.classList.contains("mj-moji-compose-btn") && topBtns[1]?.classList.contains("mj-moji-menu-btn"), "顶栏按钮应为左落笔、右菜单");
      home1.host.querySelector(".mj-moji-menu-btn").click();
      assert(!home1.host.querySelector(".mj-moji-drawer").hidden, "点击右上角菜单未展开抽屉");

      const search = home1.host.querySelector(".mj-filter-search");
      search.value = "智能笔记"; search.dispatchEvent(new Event("input"));
      assert(home1.host.querySelectorAll(".mj-moji-card").length === 1, "统一搜索未能按日记正文筛选");
      search.value = ""; search.dispatchEvent(new Event("input"));

      const monthSelect = home1.host.querySelector(".mj-browse-month");
      assert(!monthSelect.hidden, "多月份时应显示月份筛选");
      monthSelect.value = "2026-10"; monthSelect.dispatchEvent(new Event("change"));
      assert(home1.host.querySelectorAll(".mj-moji-card").length === 22, "按月份筛选数量异常");
      monthSelect.value = ""; monthSelect.dispatchEvent(new Event("change"));

      const photoBtn = home1.host.querySelector('.mj-browse-pill[data-filter="photo"]');
      assert(!photoBtn.hidden, "存在含图日记时应显示仅看含图按钮");
      photoBtn.click();
      assert(home1.host.querySelectorAll(".mj-moji-card").length === 1, "仅看含图筛选异常");
      photoBtn.click();

      home1.host.querySelector('.mj-moji-drawer .mj-filter-chip[data-category="工作"]').click();
      assert(!home1.host.querySelector(".mj-moji-drawer").hidden, "点父分类应保留抽屉便于继续选子分类");
      assert(home1.host.querySelectorAll(".mj-moji-card").length === 23, "父分类默认应包含子分类");
      home1.host.querySelector('.mj-moji-drawer .mj-filter-chip[data-category="工作/AI"]').click();
      assert(home1.host.querySelector(".mj-moji-drawer").hidden, "选中末级分类后应自动收起抽屉回到卡片流");
      assert(!home1.host.querySelector(".mj-moji-active-bar").hidden, "抽屉收起后应显示精简路径条");
      assert(home1.host.querySelectorAll(".mj-moji-card").length === 1, "子分类筛选数量异常");
      home1.unload();

      const home2 = await f.home();
      assert(home2.host.querySelector('.mj-moji-active-bar .mj-filter-path-step[aria-current="page"]')?.textContent === "AI", "返回首页后未保持所选子分类");
      assert(home2.host.querySelectorAll(".mj-moji-card").length === 1, "返回首页后未保持子分类筛选结果");

      home2.host.querySelector(".mj-moji-menu-btn").click();
      home2.host.querySelector(".mj-home-manage-toggle").click();
      home2.host.querySelector(".mj-category-enter").click();
      assert(home2.host.querySelector('.mj-category-path-step[aria-current="location"]')?.textContent === "工作", "首页未能进入子分类管理");
      home2.unload();

      const home3 = await f.home();
      assert(home3.host.querySelector('.mj-category-path-step[aria-current="location"]')?.textContent === "工作", "首页返回后未保持分类管理层级");

      const idx1 = await f.index();
      idx1.host.querySelector('.mj-filter-chip[data-category="工作"]').click();
      idx1.host.querySelector('.mj-filter-chip[data-category="工作/AI"]').click();
      idx1.unload();

      const allLink = [...home3.host.querySelectorAll(".mj-moji-drawer a.mj-action")].find(a => a.textContent.includes("批量整理"));
      assert(allLink, "首页抽屉缺少进入日记索引/批量整理入口");
      allLink.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));

      const idx2 = await f.index();
      assert(idx2.host.querySelector(".mj-filter-nav").hidden, "从首页进入索引后未重置索引筛选");
    } finally { f.cleanup(); }
  });
  await test("多标签页各自隔离保存子分类状态，不互相覆盖", async () => {
    const { f } = await indexFixture();
    try {
      const leafA = { id: "leaf-a", containerEl: f.doc.createElement("div"), view: { file: { path: "ink notes/日记索引.md" } } };
      const leafB = { id: "leaf-b", containerEl: f.doc.createElement("div"), view: { file: { path: "ink notes/日记索引.md" } } };
      const leafDiary = { id: "leaf-diary", containerEl: f.doc.createElement("div"), view: { file: { path: "test-0.md" } } };
      f.doc.body.append(leafA.containerEl, leafB.containerEl, leafDiary.containerEl);
      f.mock.workspace = {
        getLeavesOfType: () => [leafA, leafB, leafDiary],
        mostRecentLeaf: leafDiary,
        activeLeaf: leafDiary
      };
      const renderInLeaf = async leaf => {
        const host = f.doc.createElement("div");
        leaf.containerEl.appendChild(host);
        const dv = {
          container: host,
          current: () => ({ file: { path: "ink notes/日记索引.md" } }),
          el: tag => { const el = f.doc.createElement(tag); host.appendChild(el); return el; }
        };
        await new Function("dv", "app", "window", "document", "console", indexSource.replace("(async () => {", "return (async () => {"))(
          dv, f.mock, f.win, f.doc, { error: () => {} }
        );
        return host;
      };
      const hostA1 = await renderInLeaf(leafA);
      hostA1.querySelector('.mj-filter-chip[data-category="工作"]').click();
      hostA1.querySelector('.mj-filter-chip[data-category="工作/AI"]').click();
      const hostB1 = await renderInLeaf(leafB);
      hostB1.querySelector('.mj-filter-chip[data-category="生活"]').click();
      hostA1.remove(); hostB1.remove();

      const hostA2 = await renderInLeaf(leafA);
      const hostB2 = await renderInLeaf(leafB);
      assert(hostA2.querySelector('.mj-filter-path-step[aria-current="page"]')?.textContent === "AI", "标签页 A 状态丢失或被覆盖");
      assert(hostB2.querySelector('.mj-filter-path-step[aria-current="page"]')?.textContent === "生活", "标签页 B 状态丢失或被覆盖");
      assert(!f.win.__MOJI_VIEW_STATE__.index["leaf-diary"], "误写入了无关活动标签页的状态槽");
    } finally { f.cleanup(); }
  });
  await test("日记右键菜单默认仅保留移动与删除，分类支持逐级展开与搜索", async () => {
    const f = await fixture();
    try {
      const page = { type: "diary", category: "工作/AI", file: { path: "test.md", name: "测试日记" } };
      const list = ["生活", "工作", "工作/AI", "甲", "甲/乙", "甲/乙/丙", "甲/乙/丙/丁", "未分类"];
      let movedTo = "";
      f.mock.vault.read = async () => "<!-- moji-generated:start -->\n<!-- moji-hub:v4 -->\n<!-- moji-generated:end -->";
      f.mock.vault.create = async path => ({ path, extension: "md" });
      f.mock.vault.createFolder = async path => ({ path, children: [] });
      f.mock.fileManager = {
        processFrontMatter: async (file, fn) => {
          const data = { type: "diary", category: "工作/AI" };
          fn(data);
          movedTo = data.category;
        }
      };
      f.M.showPageMenu({ preventDefault() {}, stopPropagation() {}, clientX: 80, clientY: 90 }, page, list);
      await tick();

      const menu = f.doc.querySelector(".mj-context-menu");
      assert(menu, "未渲染右键菜单");
      const rootItems = menu.querySelectorAll(".mj-context-item");
      assert(rootItems.length === 2, "默认右键菜单项数过多，应仅展示移动到分类与删除");
      assert(menu.querySelector('[data-action="move"]')?.textContent.includes("AI"), "未显示当前分类提示");

      menu.querySelector('[data-action="move"]').click();
      assert(menu.classList.contains("is-category-view"), "未切换到分类选择视图");
      assert(menu.querySelector('[data-category="工作"]') && !menu.querySelector('[data-category="工作/AI"]'), "顶层分类混入子分类");
      assert(menu.querySelector('[data-category="工作"]')?.classList.contains("is-ancestor-current"), "父分类未标记当前子分类所在分支");

      menu.querySelector('[data-enter="工作"]').click();
      assert(menu.querySelector('.mj-context-self[data-category="工作"]'), "进入父级后缺少直接归入父级项");
      assert(menu.querySelector('[data-category="工作/AI"]')?.classList.contains("is-current"), "子分类未标记当前项");

      menu.querySelector(".mj-context-back").click();
      assert(menu.querySelector('[data-category="生活"]'), "返回上一级未回到顶层分类");
      menu.querySelector(".mj-context-back").click();
      assert(menu.querySelectorAll(".mj-context-item").length === 2, "从顶层分类返回未回到主菜单");

      menu.querySelector('[data-action="move"]').click();
      const search = menu.querySelector(".mj-context-search");
      assert(search, "多分类下缺少搜索框");
      search.value = "甲 / 乙 / 丙 / 丁";
      search.dispatchEvent(new Event("input"));
      assert(menu.querySelectorAll(".mj-context-list .mj-context-item").length === 1, "右键菜单路径搜索结果数量异常");
      search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await tick();
      assert(movedTo === "甲/乙/丙/丁", "回车未能移动到搜索目标分类");
      assert(!f.doc.querySelector(".mj-context-menu"), "移动后未关闭右键菜单");
      assert([...f.listeners.values()].every(set => !set.size), "关闭菜单后残留窗口监听");

      f.M.showPageMenu({ preventDefault() {}, stopPropagation() {}, clientX: 80, clientY: 90 }, page, list);
      await tick();
      f.doc.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      assert(!f.doc.querySelector(".mj-context-menu"), "Escape 未关闭右键菜单");
      assert(!f.doc.querySelector(".mj-sheet-backdrop"), "关闭菜单后残留底部遮罩");
      assert([...f.vListeners.values()].every(set => !set.size), "关闭菜单后残留 visualViewport 监听");
    } finally {
      f.M.closeMenu();
      f.cleanup();
    }
  });
  await test("移动端适配：底部抽屉遮罩关闭、长按触发菜单且分类选择器不自动抢焦弹键盘", async () => {
    const f = await fixture();
    try {
      f.mock.isMobile = true;
      const view = await f.picker();
      let focused = false;
      view.host.querySelector(".mj-picker-current").click();
      const panel = f.doc.querySelector(".mj-picker-panel");
      assert(panel && panel.classList.contains("is-mobile-sheet"), "移动端分类选择器未启用紧凑面板样式");
      const searchInput = panel.querySelector(".mj-category-search");
      assert(f.doc.activeElement !== searchInput, "移动端打开分类选择器不应自动聚焦搜索框弹出键盘");
      view.unload();
      assert([...f.vListeners.values()].every(set => !set.size), "销毁选择器后残留 visualViewport 监听");

      const page = { type: "diary", category: "生活", file: { path: "test.md", name: "测试" } };
      let openedMenu = false;
      let clickedAfterLongPress = false;
      const card = f.doc.createElement("div");
      card.addEventListener("click", () => { clickedAfterLongPress = true; });
      f.M.bindPageMenu(card, page, {
        categories: ["生活", "工作"],
        openMenu: (ev, p, list) => {
          openedMenu = true;
          f.M.showPageMenu(ev, p, list);
        }
      });

      // 滑动超过 10px 时应取消长按，不误弹菜单
      const touchStartSlide = new Event("touchstart");
      touchStartSlide.touches = [{ clientX: 50, clientY: 50 }];
      card.dispatchEvent(touchStartSlide);
      const touchMoveSlide = new Event("touchmove");
      touchMoveSlide.touches = [{ clientX: 50, clientY: 80 }];
      card.dispatchEvent(touchMoveSlide);
      await new Promise(r => window.setTimeout(r, 500));
      assert(!openedMenu, "滑动手势误触发了长按菜单");

      // 静止长按应弹出底部抽屉菜单，且吞掉松手后的误触点击
      const touchStartHold = new Event("touchstart");
      touchStartHold.touches = [{ clientX: 60, clientY: 60 }];
      card.dispatchEvent(touchStartHold);
      await new Promise(r => window.setTimeout(r, 500));
      assert(openedMenu, "长按未触发移动端底部菜单");
      const sheet = f.doc.querySelector(".mj-context-menu.is-sheet");
      const backdrop = f.doc.querySelector(".mj-sheet-backdrop");
      assert(sheet && backdrop, "窄屏/移动端未以底部抽屉与遮罩呈现菜单");
      card.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      assert(!clickedAfterLongPress, "长按触发后未拦截紧随的点击事件");

      backdrop.click();
      assert(!f.doc.querySelector(".mj-context-menu") && !f.doc.querySelector(".mj-sheet-backdrop"), "点击遮罩未关闭底部菜单");
      assert([...f.listeners.values(), ...f.vListeners.values()].every(set => !set.size), "底部抽屉关闭后残留监听");
    } finally {
      f.M.closeMenu();
      f.cleanup();
    }
  });
  await test("分类页按当前分类含子分类筛选，并优先正文、无正文回退分类", async () => {
    const f = await fixture();
    try {
      const pages = [
        { type: "diary", date: "2026-11-28", category: "工作", file: { path: "p1.md", name: "p1", raw: "## 今日记录\n项目复盘正文" } },
        { type: "diary", date: "2026-11-27", category: "工作/AI", file: { path: "p2.md", name: "p2", raw: "## 今日记录\n" } },
        { type: "diary", date: "2026-11-27", category: "工作/AI", file: { path: "p2b.md", name: "p2b", raw: "---\ntype: diary\n---\n" } },
        { type: "diary", date: "2026-11-26", category: "生活", file: { path: "p3.md", name: "p3", raw: "生活正文" } }
      ];
      const lookup = f.mock.vault.getAbstractFileByPath;
      f.mock.vault.getAbstractFileByPath = path => pages.find(page => page.file.path === path)?.file || lookup(path);
      f.mock.vault.cachedRead = async file => file.raw;
      f.M.allPages = () => pages;
      f.M.resolveImage = () => null;
      f.M.date = () => ({ weekday: 6, toFormat: fmt => fmt === "dd" ? "28" : "2026-11-28" });

      const view = await f.hub({ category: "工作" });
      const links = [...view.host.querySelectorAll(".mj-index-link")].map(a => a.textContent);
      assert(links.length === 3, "分类页未正确按父分类（含子分类）筛选");
      assert(links[0] === "项目复盘正文", "有实际正文时未优先显示正文摘要");
      assert(links[1] === "今日记录", "正文区仅含标题时未优先展示正文区内容");
      assert(links[2] === "工作 / AI", "无正文时未回退显示分类路径");
      assert(view.host.querySelector(".mj-index-foot")?.textContent === "共 3 篇日记", "分类页页脚篇数异常");
    } finally { f.cleanup(); }
  });
  for (const viewName of ["home", "index", "hub"]) {
    const labelMap = { home: "首页", index: "索引", hub: "分类页" };
    await test(labelMap[viewName] + "空正文预览分类，有正文保留摘要", async () => {
      const f = await fixture();
      try {
        const samples = [
          { raw: "", category: "生活", expected: "生活" },
          { raw: "\n \t\n", category: "工作", expected: "工作" },
          { raw: '---\ntype: diary\ncategory: "工作/AI"\n---\n', category: "工作/AI", expected: "工作 / AI" },
          { raw: '---\ntype: diary\n---\n<div class="mj-entry-meta">分类等元数据</div>\n```dataviewjs\ndv.view("ink notes/脚本/分类选择器");\n```\n-\n%% 注释 %%', category: "工作/AI", expected: "工作 / AI" },
          { raw: '---\ntype: diary\n---\n<div class="mj-entry-meta">分类等元数据</div>\n```dataviewjs\ndv.view("ink notes/脚本/分类选择器");\n```\n## 今日记录\n', category: "工作/AI", expected: "今日记录" },
          { raw: '## 今日记录\n### 静夜思\n床前明月光', category: "工作/AI", expected: "静夜思 床前明月光" },
          { raw: "![[图片.png]]", category: "生活", expected: "生活" },
          { raw: "", expected: "未分类" },
          { raw: "这是正文，不应被分类替代。", category: "工作", expected: "这是正文，不应被分类替代。" },
          viewName === "home"
            ? { raw: "文".repeat(80), category: "生活", expected: "文".repeat(71) + "…" }
            : { raw: "文".repeat(40), category: "生活", expected: "文".repeat(29) + "…" }
        ];
        const pages = samples.map((sample, i) => ({
          type: "diary", date: "2026-11-20", category: sample.category,
          file: { path: "preview-" + i + ".md", name: "预览" + i, raw: sample.raw }
        }));
        const lookup = f.mock.vault.getAbstractFileByPath;
        f.mock.vault.getAbstractFileByPath = path => pages.find(page => page.file.path === path)?.file || lookup(path);
        f.mock.vault.cachedRead = async file => file.raw;
        f.M.allPages = () => pages;
        f.M.resolveImage = () => null;
        f.M.date = () => ({ weekday: 6, toFormat: fmt => fmt === "yyyy-MM" ? "2026-11" : "2026-11-28", minus() { return this; } });
        const view = await f[viewName]();
        const links = [...view.host.querySelectorAll(".mj-index-link")];
        assert(links.length === samples.length, "预览行数量不正确");
        samples.forEach((sample, i) => {
          assert(links[i].textContent === sample.expected, "样例 " + (i + 1) + "：预期「" + sample.expected + "」，实际「" + links[i].textContent + "」");
        });
      } finally { f.cleanup(); }
    });
  }
  return JSON.stringify({ passed: results.filter(r => r.ok).length, total: results.length, results });
})();
