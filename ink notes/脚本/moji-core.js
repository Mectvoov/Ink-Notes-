/* 墨记 · 共用核心 moji-core
 * 由 脚本/首页.js、脚本/索引.js、脚本/分类选择器.js 首次调用时通过 dv.view 加载，
 * 结果挂在 window.__MOJI_CORE__，之后所有页面复用同一份函数与摘要缓存。
 * 只在这里改逻辑，三个页面同时生效；任何页面都不再复制一份实现。
 */
(async () => {
  const KEY = "__MOJI_CORE__";
  const VERSION = 18;
  if (window[KEY] && window[KEY].VERSION === VERSION) return;

  const CONFIG_PATH = "ink notes/分类配置.md";
  const HUB_DIR = "ink notes/分类/";
  const DIARY_ROOT = "ink notes/日记";
  const PICKER_VIEW = "ink notes/脚本/分类选择器";
  const HOME_VIEW = "ink notes/脚本/首页";
  const INDEX_VIEW = "ink notes/脚本/索引";
  const HUB_VIEW = "ink notes/脚本/分类页";
  const HOLE = "未分类";
  const FENCE = String.fromCharCode(96).repeat(3);
  const NAME_MAX = 8;
  const SEP = "/";
  const LEVEL_MAX = 4;
  const HUB_MARK = "<!-- moji-hub:v5 -->";
  const HUB_START = "<!-- moji-generated:start -->";
  const HUB_END = "<!-- moji-generated:end -->";
  const FALLBACK_CATEGORIES = ["生活", "工作", "学习", "灵感", HOLE];
  const WEEKDAYS_LONG = ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"];
  const WEEKDAYS_SHORT = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  const DIGITS_CN = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  const FENCE_BLOCK = new RegExp(FENCE + "[\\s\\S]*?" + FENCE, "g");

  const pad2 = value => {
    const n = Number(value) || 0;
    return n < 10 ? "0" + n : String(n);
  };

  /* ---------- 日期与时间 ---------- */

  function date(value) {
    return dv.date(value);
  }

  function isoDate(value) {
    if (value === null || value === undefined || value === "") return "";
    if (typeof value === "string") return value.slice(0, 10);
    if (value && typeof value.toFormat === "function") {
      try {
        return value.toFormat("yyyy-MM-dd");
      } catch (err) {
        /* 落到下面的兜底 */
      }
    }
    if (typeof value === "number") {
      const stamp = new Date(value);
      if (!Number.isNaN(stamp.getTime())) {
        return stamp.getFullYear() + "-" + pad2(stamp.getMonth() + 1) + "-" + pad2(stamp.getDate());
      }
    }
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value.getFullYear() + "-" + pad2(value.getMonth() + 1) + "-" + pad2(value.getDate());
    }
    const fallback = new Date(value);
    if (!Number.isNaN(fallback.getTime())) {
      return fallback.getFullYear() + "-" + pad2(fallback.getMonth() + 1) + "-" + pad2(fallback.getDate());
    }
    return String(value).slice(0, 10);
  }

  function pageDate(page) {
    return isoDate(page && page.date);
  }

  /* YAML 可能把 15:23:45 解析成 55425（sexagesimal），这里统一还原成 HH:mm:ss */
  function formatTime(value) {
    if (value === null || value === undefined || value === "") return "--:--:--";
    if (typeof value === "number" && Number.isFinite(value)) {
      const total = Math.abs(Math.floor(value));
      return pad2(Math.floor(total / 3600) % 24) + ":" + pad2(Math.floor(total / 60) % 60) + ":" + pad2(total % 60);
    }
    const text = String(value).trim();
    const parts = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (parts) return pad2(parts[1]) + ":" + parts[2] + ":" + (parts[3] || "00");
    return text;
  }

  function pageKey(page) {
    const name = page && page.file && page.file.name ? page.file.name : "";
    return pageDate(page) + " " + formatTime(page && page.time) + " " + name;
  }

  function weekdayNumber(value) {
    if (value && typeof value.weekday === "number") return value.weekday;
    const day = value instanceof Date ? value : new Date(isoDate(value) + "T00:00:00");
    if (Number.isNaN(day.getTime())) return 1;
    const index = day.getDay();
    return index === 0 ? 7 : index;
  }

  function weekdayLong(value) {
    return WEEKDAYS_LONG[weekdayNumber(value) - 1];
  }

  function weekdayShort(value) {
    return WEEKDAYS_SHORT[weekdayNumber(value) - 1];
  }

  function chineseMonth(value) {
    let year;
    let month;
    if (value && typeof value.year === "number" && typeof value.month === "number") {
      year = value.year;
      month = value.month;
    } else {
      const day = value instanceof Date ? value : new Date(isoDate(value) + "T00:00:00");
      year = day.getFullYear();
      month = day.getMonth() + 1;
    }
    const y = String(year).split("").map(digit => DIGITS_CN[Number(digit)] || "").join("");
    const m = month <= 9 ? DIGITS_CN[month] : "\u5341" + (month === 10 ? "" : DIGITS_CN[month - 10]);
    return y + "\u5e74 " + m + "\u6708";
  }

  function isoWeek(value) {
    const stamp = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(stamp.getTime())) return "";
    const utc = new Date(Date.UTC(stamp.getFullYear(), stamp.getMonth(), stamp.getDate()));
    const dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
    return utc.getUTCFullYear() + "-W" + pad2(weekNo);
  }

  function diaryTimestampParts(mtimeMs) {
    const stamp = mtimeMs instanceof Date ? mtimeMs : new Date(mtimeMs);
    if (Number.isNaN(stamp.getTime())) return null;
    const yyyy = String(stamp.getFullYear());
    const mm = pad2(stamp.getMonth() + 1);
    const dd = pad2(stamp.getDate());
    return {
      date: yyyy + "-" + mm + "-" + dd,
      slashDate: yyyy + "/" + mm + "/" + dd,
      week: isoWeek(stamp),
      weekday: weekdayLong(stamp),
      time: pad2(stamp.getHours()) + ":" + pad2(stamp.getMinutes()) + ":" + pad2(stamp.getSeconds())
    };
  }

  function applyDiaryTimestamp(raw, mtimeMs) {
    const parts = diaryTimestampParts(mtimeMs);
    if (!parts || typeof raw !== "string") return raw;

    const fmMatch = raw.match(/^---(\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/);
    if (!fmMatch) return raw;

    const eol = fmMatch[1];
    const fmBody = fmMatch[2];
    if (!/^type:\s*["']?diary["']?\s*$/m.test(fmBody)) return raw;

    const updates = [
      ["date", parts.date],
      ["week", parts.week],
      ["weekday", parts.weekday],
      ["time", '"' + parts.time + '"']
    ];
    const seen = new Set();
    const nextLines = fmBody.split(/\r?\n/).map(line => {
      for (const [key, val] of updates) {
        if (new RegExp("^" + key + ":\\s*").test(line)) {
          seen.add(key);
          return key + ": " + val;
        }
      }
      return line;
    });
    updates.forEach(([key, val]) => {
      if (!seen.has(key)) nextLines.push(key + ": " + val);
    });

    const nextFm = "---" + eol + nextLines.join(eol) + fmMatch[3];
    const rest = raw.slice(fmMatch[0].length);
    const nextRest = rest.replace(
      /(<div\s+class="mj-entry-meta">)([\s\S]*?)(<\/div>)/,
      (full, open, inner, close) => open + inner
        .replace(/(<span\s+class="mj-entry-date">)[^<]*(<\/span>)/, "$1" + parts.slashDate + "$2")
        .replace(/(<span\s+class="mj-entry-time">)[^<]*(<\/span>)/, "$1" + parts.time + "$2")
        .replace(/(<span\s+class="mj-entry-weekday">)[^<]*(<\/span>)/, "$1" + parts.weekday + "$2")
        + close
    );
    return nextFm + nextRest;
  }

  /* ---------- 修改后自动同步日记日期与时间 ---------- */

  const AUTO_TIME_ACTIVE_DELAY = 2500;
  const AUTO_TIME_BACKGROUND_DELAY = 150;
  const AUTO_TIME_IGNORE_TTL = 5000;
  const autoTimeSuppress = new Map();
  const autoTimeIgnored = new Map();
  const autoTimeInFlight = new Set();
  const autoTimeTimers = new Map();
  const scheduleTimer = (fn, ms) => (typeof window.setTimeout === "function" ? window.setTimeout(fn, ms) : setTimeout(fn, ms));
  const cancelTimer = id => (typeof window.clearTimeout === "function" ? window.clearTimeout(id) : clearTimeout(id));

  function rememberIgnoredRaw(path, raw) {
    if (!path || typeof raw !== "string") return;
    autoTimeIgnored.set(path, { raw, expiresAt: Date.now() + AUTO_TIME_IGNORE_TTL });
  }

  function isIgnoredRaw(path, raw) {
    const entry = autoTimeIgnored.get(path);
    if (!entry) return false;
    if (Date.now() > entry.expiresAt) {
      autoTimeIgnored.delete(path);
      return false;
    }
    return entry.raw === raw;
  }

  async function withAutoTimeSuppressed(file, task) {
    const path = file && file.path;
    if (!path) return task();
    const hadPending = autoTimeTimers.has(path);
    autoTimeSuppress.set(path, (autoTimeSuppress.get(path) || 0) + 1);
    try {
      return await task();
    } finally {
      if (!hadPending) {
        try {
          if (app && app.vault && typeof app.vault.read === "function") {
            const current = app.vault.getAbstractFileByPath(path);
            if (current) rememberIgnoredRaw(path, await app.vault.read(current));
          }
        } catch (err) {
          /* 忽略快照读取失败 */
        }
      }
      const next = (autoTimeSuppress.get(path) || 1) - 1;
      if (next <= 0) autoTimeSuppress.delete(path);
      else autoTimeSuppress.set(path, next);
    }
  }

  function isDiaryFile(file) {
    if (!file || file.extension !== "md" || typeof file.path !== "string") return false;
    if (!file.path.startsWith(DIARY_ROOT + "/")) return false;
    const front = app && app.metadataCache && typeof app.metadataCache.getFileCache === "function"
      ? app.metadataCache.getFileCache(file)?.frontmatter
      : null;
    if (front && front.type !== undefined) return front.type === "diary";
    return true;
  }

  function activeFilePath() {
    try {
      const file = app && app.workspace && typeof app.workspace.getActiveFile === "function"
        ? app.workspace.getActiveFile()
        : null;
      return file ? file.path : "";
    } catch (err) {
      return "";
    }
  }

  async function syncDiaryTimestamp(file, options) {
    if (!isDiaryFile(file)) return false;
    const path = file.path;
    if (autoTimeInFlight.has(path) || (autoTimeSuppress.get(path) || 0) > 0) return false;
    const currentFile = app && app.vault ? app.vault.getAbstractFileByPath(path) : null;
    if (!currentFile || currentFile.extension !== "md") return false;

    const force = !!(options && options.force);
    const stamp = options && options.mtime !== undefined
      ? options.mtime
      : (currentFile.stat && typeof currentFile.stat.mtime === "number" ? currentFile.stat.mtime : Date.now());

    autoTimeInFlight.add(path);
    try {
      const before = await app.vault.read(currentFile);
      if (!force && isIgnoredRaw(path, before)) return false;
      const preview = applyDiaryTimestamp(before, stamp);
      if (preview === before) return false;

      let written = before;
      let changed = false;
      if (typeof app.vault.process === "function") {
        await app.vault.process(currentFile, raw => {
          if (!force && isIgnoredRaw(path, raw)) return raw;
          const next = applyDiaryTimestamp(raw, stamp);
          if (next === raw) return raw;
          written = next;
          changed = true;
          return next;
        });
      } else {
        written = preview;
        changed = true;
        await app.vault.modify(currentFile, preview);
      }

      if (changed) {
        rememberIgnoredRaw(path, written);
        excerptCache.delete(path);
        if (activeFilePath() !== path) refresh();
      }
      return changed;
    } catch (error) {
      console.warn("墨记：同步日记修改时间失败", error);
      return false;
    } finally {
      autoTimeInFlight.delete(path);
    }
  }

  function scheduleDiaryTimestamp(file) {
    if (!isDiaryFile(file)) return;
    const path = file.path;
    if (autoTimeInFlight.has(path) || (autoTimeSuppress.get(path) || 0) > 0) return;

    const prev = autoTimeTimers.get(path);
    if (prev) cancelTimer(prev.id);

    const delay = activeFilePath() === path ? AUTO_TIME_ACTIVE_DELAY : AUTO_TIME_BACKGROUND_DELAY;
    const id = scheduleTimer(() => {
      autoTimeTimers.delete(path);
      syncDiaryTimestamp(file);
    }, delay);
    autoTimeTimers.set(path, { id, file });
  }

  function flushPendingTimestamps() {
    const active = activeFilePath();
    Array.from(autoTimeTimers.entries()).forEach(([path, entry]) => {
      if (path === active) return;
      cancelTimer(entry.id);
      autoTimeTimers.delete(path);
      syncDiaryTimestamp(entry.file);
    });
  }

  // 只认本次创建的文件对象；绝不按日期或空白内容扫描已有日记。
  const blankCreates = new WeakMap();
  const drafts = new Map();

  function forgetDraft(file) {
    blankCreates.delete(file);
    const draft = drafts.get(file);
    if (draft?.timer != null) cancelTimer(draft.timer);
    drafts.delete(file);
  }

  function trackDraft(file, raw, initializing = false) {
    if (!isDiaryFile(file)) return;
    forgetDraft(file);
    drafts.set(file, {
      path: file.path, raw, initializing, seen: app.workspace.getActiveFile?.() === file,
      stamp: file.stat?.mtime, timer: null
    });
  }

  function expectDiaryTemplate(file, head) {
    const created = blankCreates.get(file);
    if (!created || Date.now() - created > 30000 || file.stat?.size !== 0) return;
    const tail = FENCE + 'dataviewjs\ndv.view("' + PICKER_VIEW + '")\n' + FENCE + "\n\n\n";
    trackDraft(file, head + tail, true);
  }

  function untouchedAfterLeave(file, draft) {
    if (drafts.get(file) !== draft || draft.initializing || !draft.seen ||
        file.path !== draft.path || file.stat?.mtime !== draft.stamp ||
        app.vault.getAbstractFileByPath(draft.path) !== file ||
        autoTimeInFlight.has(draft.path) || autoTimeTimers.has(draft.path) ||
        autoTimeSuppress.has(draft.path) || categoryMutationBusy) return false;
    const active = app.workspace.getActiveFile();
    if (active === file || active?.path === draft.path) return false;
    const views = app.workspace.getLeavesOfType("markdown").filter(l => l.view.file?.path === draft.path);
    if (!views.length) return true;
    // 焦点暂时离开编辑器、分屏仍在显示、编辑区存在未保存内容时均保留。
    if (!active || views.length !== 1 || views[0].isDeferred) return false;
    const view = views[0].view;
    if (view.file !== file || view.getViewData?.() !== draft.raw) return false;
    return view.getMode?.() === "preview" || view.editor?.getValue?.() === draft.raw;
  }

  async function discardUntouched(file, draft) {
    try {
      if (!untouchedAfterLeave(file, draft)) return;
      const raw = await app.vault.read(file);
      if (raw !== draft.raw || !untouchedAfterLeave(file, draft)) return;
      const option = app.vault.getConfig?.("trashOption");
      if (!["local", "system"].includes(option) || !app.vault.trash) return;
      await app.vault.trash(file, option === "system");
      excerptCache.delete(draft.path);
      notify("未编辑的新日记已移至回收站");
    } catch {
      // 文件、编辑器或回收站状态不确定时不再重试，更不永久删除。
    } finally {
      if (drafts.get(file) === draft) forgetDraft(file);
    }
  }

  function checkDrafts() {
    if (!drafts.size) return;
    const active = app.workspace.getActiveFile?.();
    for (const [file, draft] of drafts) {
      if (active === file) {
        if (draft.timer != null) forgetDraft(file);
        else draft.seen = true;
      } else if (draft.seen && !draft.initializing && draft.timer == null) {
        draft.timer = scheduleTimer(() => discardUntouched(file, draft), 1200);
      }
    }
  }

  function onDiaryModify(file) {
    const draft = drafts.get(file);
    if (draft?.initializing) {
      // 仅第一次模板落盘可成为基线，后续任意写入都会永久取消本次清理。
      draft.initializing = false;
      draft.stamp = file.stat?.mtime;
      checkDrafts();
      return;
    }
    forgetDraft(file);
    scheduleDiaryTimestamp(file);
  }

  function setupAutoTimestampWatcher() {
    if (typeof window.__MOJI_MTIME_CLEANUP__ === "function") {
      try { window.__MOJI_MTIME_CLEANUP__(); } catch (err) { /* 忽略旧监听清理异常 */ }
      window.__MOJI_MTIME_CLEANUP__ = null;
    }
    if (!app || !app.vault || typeof app.vault.on !== "function") return;

    const refs = [];
    function listen(source, event, handler) {
      if (source?.on) refs.push([source, source.on(event, handler)]);
    }
    listen(app.vault, "create", file => {
      if (app.workspace?.layoutReady !== false && file.stat?.size === 0 && isDiaryFile(file)) {
        blankCreates.set(file, Date.now());
      }
    });
    listen(app.vault, "modify", onDiaryModify);
    listen(app.vault, "rename", forgetDraft);
    listen(app.vault, "delete", forgetDraft);
    listen(app.workspace, "editor-change", (editor, info) => {
      const file = info?.file || app.workspace.getActiveFile?.();
      if (file) forgetDraft(file);
    });
    listen(app.workspace, "active-leaf-change", () => {
      flushPendingTimestamps();
      checkDrafts();
    });
    listen(app.workspace, "file-open", checkDrafts);
    listen(app.workspace, "layout-change", checkDrafts);

    window.__MOJI_MTIME_CLEANUP__ = () => {
      for (const [source, ref] of refs) if (ref) source.offref?.(ref);
      for (const file of drafts.keys()) forgetDraft(file);
      Array.from(autoTimeTimers.values()).forEach(entry => cancelTimer(entry.id));
      autoTimeTimers.clear();
    };
  }

  /* ---------- 文本 ---------- */

  function display(value, fallback) {
    const empty = fallback === undefined ? HOLE : fallback;
    if (Array.isArray(value)) return value.length ? value.join(" \u00b7 ") : empty;
    if (value === null || value === undefined || value === "") return empty;
    return String(value);
  }

  const RE_FM = /^---[\s\S]*?---\s*/;
  const RE_ENTRY_META = /<div class="mj-entry-meta">[\s\S]*?<\/div>/g;
  const RE_COMMENT = /%%[\s\S]*?%%/g;
  const RE_WIKI_IMG = /!\[\[[^\]]+\]\]/g;
  const RE_MD_IMG = /!\[[^\]]*\]\([^)]+\)/g;
  const RE_CALLOUT = /^>\s*\[![^\]]+\]\s*$/gm;
  const RE_QUOTE = /^>\s?/gm;
  const RE_EMPTY_BULLET = /^-\s*$/gm;
  const RE_HR = /^[-*_]{3,}\s*$/gm;
  const RE_HEADING_PREFIX = /^#{1,6}\s+/gm;
  const RE_DEFAULT_HEADING = /^#{1,6}\s+今日记录\s*$/gm;
  const RE_SPACES = /\s+/g;

  function cleanBodyText(raw) {
    const body = String(raw || "")
      .replace(FENCE_BLOCK, " ")
      .replace(RE_FM, "")
      .replace(RE_ENTRY_META, "")
      .replace(RE_COMMENT, "")
      .replace(RE_WIKI_IMG, "")
      .replace(RE_MD_IMG, "")
      .replace(RE_CALLOUT, "")
      .replace(RE_QUOTE, "")
      .replace(RE_EMPTY_BULLET, "")
      .replace(RE_HR, "");

    const clean = source => source
      .replace(RE_HEADING_PREFIX, "")
      .replace(RE_SPACES, " ")
      .trim();

    /* 正文区包含实际内容或自定义标题时优先展示，仅剩默认「今日记录」时也优先展示正文区文本 */
    return clean(body.replace(RE_DEFAULT_HEADING, "")) || clean(body);
  }

  function truncateText(text, limit) {
    const max = limit || 30;
    return text.length > max ? text.slice(0, max - 1) + "…" : text;
  }

  function excerpt(raw, limit) {
    return truncateText(cleanBodyText(raw), limit);
  }

  const excerptCache = new Map();
  const verifiedHubs = new Map();
  const imageCache = new Map();

  function isMobile() {
    if (app && typeof app.isMobile === "boolean") return app.isMobile;
    return !!(typeof document !== "undefined" && document.body && document.body.classList
      && (document.body.classList.contains("is-mobile") || document.body.classList.contains("is-phone")));
  }

  // 弹层以可见视口为准：软键盘、缩放和平移不会改变布局视口的宽高。
  function visibleViewport() {
    const vv = window.visualViewport;
    const width = vv?.width || window.innerWidth || document.documentElement?.clientWidth || 0;
    const height = vv?.height || window.innerHeight || document.documentElement?.clientHeight || 0;
    const left = vv?.offsetLeft || 0;
    const top = vv?.offsetTop || 0;
    const bottomInset = Math.max(0, (window.innerHeight || height) - top - height);
    return { width, height, left, top, bottomInset };
  }

  function isCompactViewport(viewport = visibleViewport()) {
    return isMobile() || (viewport.width > 0 && viewport.width <= 600);
  }

  function notify(message) {
    if (typeof Notice === "function") {
      try {
        new Notice(message);
        return;
      } catch (err) {
        /* 回退到 alert */
      }
    }
    if (typeof window !== "undefined" && typeof window.alert === "function") {
      window.alert(message);
    }
  }

  const emptyPreview = () => ({ summary: "", longSummary: "", imagePath: "" });

  function previewHit(file) {
    const hit = excerptCache.get(file.path);
    return hit && hit.stamp === (file.stat?.mtime ?? 0) ? hit : null;
  }

  async function cachedPreview(file) {
    if (!file) return emptyPreview();
    const path = file.path;
    let hit = previewHit(file);
    if (!hit) {
      // 同一版本共享在途读取。失效时直接移除记录，旧请求不会回填新缓存。
      hit = { stamp: file.stat?.mtime ?? 0 };
      excerptCache.set(path, hit);
      hit.pending = (async () => {
        let raw;
        try {
          raw = await app.vault.cachedRead(file);
        } catch {
          if (excerptCache.get(path) === hit) excerptCache.delete(path);
          return emptyPreview();
        }
        const cleaned = cleanBodyText(raw);
        hit.value = {
          summary: truncateText(cleaned, 30),
          longSummary: truncateText(cleaned, 72),
          imagePath: firstImage(raw)
        };
        hit.pending = null;
        return hit.value;
      })();
    }
    return { ...(hit.value || await hit.pending) };
  }

  /* 移动端限制并发读盘，避免数百篇日记同时打开文件造成卡顿 */
  async function loadPreviews(files, concurrency) {
    const list = Array.isArray(files) ? files : [];
    const output = new Array(list.length);
    const pending = [];
    for (let i = 0; i < list.length; i += 1) {
      const file = list[i];
      const hit = file && previewHit(file);
      if (!file) output[i] = emptyPreview();
      else if (hit?.value) output[i] = { ...hit.value };
      else pending.push(i);
    }
    if (!pending.length) return output;
    const limit = Math.max(1, Math.min(pending.length, Number(concurrency) || (isMobile() ? 10 : 24)));
    let cursor = 0;
    const worker = async () => {
      while (cursor < pending.length) {
        const index = pending[cursor];
        cursor += 1;
        output[index] = await cachedPreview(list[index]);
      }
    };
    await Promise.all(Array.from({ length: limit }, worker));
    return output;
  }

  async function cachedExcerpt(file) {
    const preview = await cachedPreview(file);
    return preview.summary;
  }

  function clearCache() {
    excerptCache.clear();
    verifiedHubs.clear();
    imageCache.clear();
  }

  function firstImage(raw) {
    const wiki = String(raw || "").match(/!\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/);
    if (wiki) return wiki[1].trim();
    const markdown = String(raw || "").match(/!\[[^\]]*\]\(([^)]+)\)/);
    return markdown ? markdown[1].trim() : "";
  }

  function resolveImage(imagePath) {
    if (!imagePath) return null;
    const cached = imageCache.get(imagePath);
    if (cached && app.vault && app.vault.getAbstractFileByPath(cached.path) === cached) return cached;
    const byCache = app.metadataCache && typeof app.metadataCache.getFirstLinkpathDest === "function"
      ? app.metadataCache.getFirstLinkpathDest(imagePath, "")
      : null;
    if (byCache) {
      imageCache.set(imagePath, byCache);
      return byCache;
    }
    const byPath = app.vault && typeof app.vault.getAbstractFileByPath === "function"
      ? app.vault.getAbstractFileByPath(imagePath)
      : null;
    if (byPath) {
      imageCache.set(imagePath, byPath);
      return byPath;
    }
    const files = app.vault && typeof app.vault.getFiles === "function" ? app.vault.getFiles() : [];
    const found = files.find(file => file.path.endsWith("/" + imagePath) || file.name === imagePath) || null;
    if (found) imageCache.set(imagePath, found);
    return found;
  }

  /* ---------- DOM 与视图状态 ---------- */

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function link(path, label, className) {
    const node = el("a", "internal-link " + (className || ""), label);
    node.href = path;
    node.dataset.href = path;
    return node;
  }

  // 三个日记视图共享分页边界。仅渲染本页并延续上一页的月份分组。
  function createDiaryPager(region, {
    pageSize = 40, monthClass = "mj-index-month", row = entry => entry.row, onMore
  } = {}) {
    let pool = [];
    let shown = 0;
    const button = el("button", "mj-load-more");
    button.type = "button";
    button.addEventListener("click", () => {
      append(pageSize);
      onMore?.();
    });

    function append(count) {
      button.remove();
      const fragment = region.ownerDocument.createDocumentFragment();
      const end = Math.min(pool.length, shown + count);
      for (; shown < end; shown++) {
        const entry = pool[shown];
        if (!shown || entry.month !== pool[shown - 1].month) {
          fragment.appendChild(el("div", monthClass, entry.month));
        }
        fragment.appendChild(row(entry));
      }
      if (shown < pool.length) {
        button.textContent = "展开更多日记（还有 " + (pool.length - shown) + " 篇）";
        fragment.appendChild(button);
      }
      region.appendChild(fragment);
    }

    return {
      button,
      get shown() { return shown; },
      render(entries, limit = pageSize) {
        pool = entries;
        shown = 0;
        region.replaceChildren();
        append(limit);
      }
    };
  }

  function getViewStore() {
    const store = window.__MOJI_VIEW_STATE__ || (window.__MOJI_VIEW_STATE__ = { index: {}, home: {} });
    if (!store.index) store.index = {};
    if (!store.home) store.home = {};
    return store;
  }

  function leafKey(container, expectedPath) {
    try {
      const ws = app && app.workspace;
      const leaves = ws && typeof ws.getLeavesOfType === "function" ? ws.getLeavesOfType("markdown") : [];
      const byDom = container && leaves.find(leaf => leaf && leaf.containerEl && typeof leaf.containerEl.contains === "function" && leaf.containerEl.contains(container));
      if (byDom && byDom.id) return byDom.id;
      if (expectedPath) {
        const byPath = leaves.filter(leaf => leaf && leaf.view && leaf.view.file && leaf.view.file.path === expectedPath);
        if (byPath.length === 1 && byPath[0].id) return byPath[0].id;
      }
      const active = ws && (ws.mostRecentLeaf || ws.activeLeaf);
      if (active && active.id && (!expectedPath || !active.view || !active.view.file || active.view.file.path === expectedPath)) {
        return active.id;
      }
    } catch (err) {
      /* 隔离测试环境无 workspace 时回退默认槽位 */
    }
    return "default";
  }

  function buildDiaryRow(page, day, preview, options) {
    const opts = options || {};
    const makeNode = (this && typeof this.el === "function") ? this.el : el;
    const makeLink = (this && typeof this.link === "function") ? this.link : link;
    const findImage = (this && typeof this.resolveImage === "function") ? this.resolveImage : resolveImage;
    const openMenu = (this && typeof this.showPageMenu === "function") ? this.showPageMenu : showPageMenu;

    const category = canonicalName(page && page.category) || HOLE;
    const label = categoryLabel(category) || HOLE;
    const summary = preview && preview.summary ? preview.summary : "";
    const imagePath = preview && preview.imagePath ? preview.imagePath : "";

    const row = makeNode("div", "mj-index-entry");
    row.dataset.category = category;

    let selectionLabel = null;
    let checkbox = null;
    if (opts.selectable) {
      selectionLabel = makeNode("label", "mj-entry-select");
      selectionLabel.hidden = true;
      checkbox = makeNode("input", "mj-entry-checkbox");
      checkbox.type = "checkbox";
      checkbox.setAttribute("aria-label", "选择日记：" + ((page.file && page.file.name) || (page.file && page.file.path) || ""));
      if (typeof opts.onSelect === "function") {
        checkbox.addEventListener("change", () => opts.onSelect(checkbox.checked));
      }
      selectionLabel.appendChild(checkbox);
      row.appendChild(selectionLabel);
    }

    const dateBlock = makeNode("div", "mj-index-date");
    dateBlock.appendChild(makeNode("strong", "", day.toFormat("dd")));
    dateBlock.appendChild(makeNode("span", "mj-index-time", formatTime(page.time)));
    dateBlock.appendChild(makeNode("span", "mj-index-weekday", weekdayShort(day)));

    const copy = makeNode("div", "mj-index-copy");
    copy.appendChild(makeLink(page.file.path, summary || label, "mj-index-link"));

    const meta = makeNode("div", "mj-index-meta");
    meta.appendChild(makeNode("span", "", label));
    if (page.mood) meta.appendChild(makeNode("span", "", String(page.mood)));
    if (page.weather) meta.appendChild(makeNode("span", "", String(page.weather)));
    copy.appendChild(meta);

    row.appendChild(dateBlock);
    row.appendChild(copy);

    const imageFile = imagePath ? findImage(imagePath) : null;
    if (imageFile) {
      const thumbnail = makeNode("img", "mj-index-thumb");
      thumbnail.src = app.vault.getResourcePath(imageFile);
      thumbnail.alt = "";
      thumbnail.loading = "lazy";
      thumbnail.decoding = "async";
      row.classList.add("has-thumb");
      row.appendChild(thumbnail);
    }

    row.title = "\u53f3\u952e\u6216\u957f\u6309\uff1a\u79fb\u52a8\u5206\u7c7b\u6216\u5220\u9664";
    bindPageMenu(row, page, {
      canContextMenu: opts.canContextMenu,
      getCategories: opts.getCategories,
      categories: opts.categories,
      openMenu
    });

    return { row, category, checkbox, selectionLabel };
  }

  /* 桌面右键 + 移动端长按（460ms，滑动取消并吞掉松手后的误触 click） */
  function bindPageMenu(element, page, options) {
    const opts = options || {};
    const openMenu = typeof opts.openMenu === "function" ? opts.openMenu : showPageMenu;
    const canOpen = () => typeof opts.canContextMenu !== "function" || !!opts.canContextMenu();
    const resolveCategories = () => (typeof opts.getCategories === "function" ? opts.getCategories() : opts.categories);

    let pressTimer = 0;
    let startX = 0;
    let startY = 0;
    let suppressClickUntil = 0;

    const clearPress = () => {
      if (pressTimer) {
        cancelTimer(pressTimer);
        pressTimer = 0;
      }
    };

    element.addEventListener("contextmenu", event => {
      if (!canOpen()) {
        event.preventDefault();
        return;
      }
      openMenu(event, page, resolveCategories());
    });

    element.addEventListener("touchstart", event => {
      if (!canOpen()) return;
      if (!event.touches || event.touches.length !== 1) {
        clearPress();
        return;
      }
      const touch = event.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      clearPress();
      pressTimer = scheduleTimer(() => {
        pressTimer = 0;
        if (!canOpen()) return;
        suppressClickUntil = Date.now() + 700;
        try {
          if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
            navigator.vibrate(12);
          }
        } catch (err) {
          /* 忽略震动权限限制 */
        }
        openMenu({
          clientX: startX,
          clientY: startY,
          preventDefault() {},
          stopPropagation() {}
        }, page, resolveCategories());
      }, 460);
    }, { passive: true });

    element.addEventListener("touchmove", event => {
      if (!pressTimer || !event.touches || !event.touches.length) return;
      const touch = event.touches[0];
      if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > 10) {
        clearPress();
      }
    }, { passive: true });

    element.addEventListener("touchend", clearPress, { passive: true });
    element.addEventListener("touchcancel", clearPress, { passive: true });

    element.addEventListener("click", event => {
      if (Date.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
  }

  /* ---------- 分类 ---------- */

  /* 分类是一个用 SEP 连接的路径，例如「工作/项目/周会」，最多 LEVEL_MAX 级。
   * 每级都是一段文件名安全的名称，hub 页按 分类/父/子.md 存放。 */

  function splitPath(value) {
    return String(value === null || value === undefined ? "" : value)
      .split(SEP)
      .map(part => part.trim())
      .filter(Boolean);
  }

  function joinPath(parts) {
    return (parts || [])
      .map(part => String(part === null || part === undefined ? "" : part).trim())
      .filter(Boolean)
      .join(SEP);
  }

  function canonicalName(value) {
    return joinPath(splitPath(value));
  }

  function depthOf(value) {
    return splitPath(value).length;
  }

  function parentOf(value) {
    const parts = splitPath(value);
    parts.pop();
    return joinPath(parts);
  }

  function leafOf(value) {
    const parts = splitPath(value);
    return parts.length ? parts[parts.length - 1] : "";
  }

  function existingCategory(nodeMap, name, fallback = null) {
    for (let path = canonicalName(name); path; path = parentOf(path)) {
      if (nodeMap.has(path)) return path;
    }
    return fallback;
  }

  function searchCategoryNodes(nodes, query) {
    const key = categorySearchKey(query);
    return key ? nodes.filter(node => categorySearchKey(node.name).includes(key)) : [];
  }

  function categoryLabel(value) {
    return splitPath(value).join(" / ");
  }

  function categorySearchKey(value) {
    return canonicalName(value).toLocaleLowerCase();
  }

  function isUnder(value, ancestor) {
    const name = String(value === null || value === undefined ? "" : value).trim();
    const root = String(ancestor === null || ancestor === undefined ? "" : ancestor).trim();
    if (!name || !root) return false;
    return name === root || name.indexOf(root + SEP) === 0;
  }

  function segmentIssue(value) {
    const name = value;
    if (!name) return "名称不能为空";
    if (name.length > NAME_MAX) return "每级名称最多 " + NAME_MAX + " 个字";
    if (/[\\:*?"<>|#^\[\]]/.test(name)) return '名称不能包含 \\ : * ? " < > | # ^ [ ]';
    if (/[\u0000-\u001f\u007f]/.test(name)) return "名称不能包含控制字符";
    if (name === "." || name === "..") return "名称不可用";
    if (/^[.\-]/.test(name)) return "名称不能以 . 或 - 开头";
    if (/[. \u3000]$/.test(name)) return "名称不能以空格或 . 结尾";
    if (/\u3000/.test(name)) return "名称不能包含全角空格";
    return null;
  }

  function nameIssue(value) {
    const raw = String(value === null || value === undefined ? "" : value).trim();
    if (!raw) return "名称不能为空";
    const parts = raw.split(SEP);
    if (parts.length > 1) {
      if (parts.length > LEVEL_MAX) return "最多 " + LEVEL_MAX + " 级分类";
      if (parts.some(part => !part.trim())) return "分类层级不能有空段";
      for (let index = 0; index < parts.length; index += 1) {
        const issue = segmentIssue(parts[index].trim());
        if (issue) return "第 " + (index + 1) + " 级：" + issue;
      }
      return null;
    }
    return segmentIssue(raw);
  }

  function configFile() {
    return app.vault.getAbstractFileByPath(CONFIG_PATH);
  }

  function configuredCategories() {
    const file = configFile();
    const cache = file ? app.metadataCache.getFileCache(file) : null;
    const stored = cache && cache.frontmatter ? cache.frontmatter.categories : null;
    if (Array.isArray(stored) && stored.length) {
      const list = [];
      stored.forEach(item => {
        const name = canonicalName(item);
        if (name && list.indexOf(name) < 0) list.push(name);
      });
      if (list.length) return list;
    }
    return FALLBACK_CATEGORIES.slice();
  }

  /* 父级永远排在子级前，同级保持原有顺序 */
  function sortCategories(list) {
    const names = [];
    (list || []).forEach(item => {
      const name = canonicalName(item);
      if (name && names.indexOf(name) < 0) names.push(name);
    });
    const output = [];
    const seen = new Set();
    const visit = name => {
      if (seen.has(name)) return;
      seen.add(name);
      output.push(name);
      names.forEach(child => {
        if (parentOf(child) === name) visit(child);
      });
    };
    names.forEach(name => {
      const parent = parentOf(name);
      if (!parent || names.indexOf(parent) < 0) visit(name);
    });
    names.forEach(visit);
    return output;
  }

  function categories(pages) {
    const collected = [];
    const push = value => {
      const name = canonicalName(value);
      if (name && collected.indexOf(name) < 0) collected.push(name);
    };
    configuredCategories().forEach(push);
    (pages || []).forEach(page => push(page && page.category));
    /* 旧数据可能只有「工作/会议」而没有「工作」，补齐父级链 */
    collected.slice().forEach(name => {
      let parent = parentOf(name);
      while (parent) {
        if (collected.indexOf(parent) < 0) collected.push(parent);
        parent = parentOf(parent);
      }
    });
    const ordered = sortCategories(collected).filter(name => name !== HOLE);
    ordered.push(HOLE);
    return ordered;
  }

  function countByCategory(pages) {
    const counts = new Map();
    (pages || []).forEach(page => {
      const name = canonicalName(page && page.category) || HOLE;
      counts.set(name, (counts.get(name) || 0) + 1);
    });
    return counts;
  }

  /* [{ name, label, leaf, parent, depth, own, total, children }] 森林 */
  function categoryTree(pages) {
    const counts = countByCategory(pages);
    const nodes = categories(pages).map(name => ({
      name,
      label: categoryLabel(name),
      leaf: leafOf(name),
      parent: parentOf(name),
      depth: depthOf(name),
      own: counts.get(name) || 0,
      total: 0,
      children: []
    }));
    const index = new Map();
    nodes.forEach(node => index.set(node.name, node));
    const roots = [];
    nodes.forEach(node => {
      const parent = node.parent ? index.get(node.parent) : null;
      if (parent) parent.children.push(node);
      else roots.push(node);
    });
    const tally = node => {
      node.total = node.own + node.children.reduce((sum, child) => sum + tally(child), 0);
      return node.total;
    };
    roots.forEach(tally);
    return roots;
  }

  function flattenTree(roots) {
    const output = [];
    const walk = node => {
      output.push(node);
      (node.children || []).forEach(walk);
    };
    (roots || []).forEach(walk);
    return output;
  }

  /* 分类树的 name → node 表（已含配置里还没有日记的分类） */
  function categoryNodeMap(pages) {
    const map = new Map();
    flattenTree(categoryTree(pages)).forEach(node => map.set(node.name, node));
    return map;
  }

  function hubLink(name) {
    return HUB_DIR + name;
  }

  function hubPath(name) {
    return hubLink(name) + ".md";
  }

  function hubText(name) {
    const parts = splitPath(name);
    const crumbs = parts.map((part, index) => {
      const path = joinPath(parts.slice(0, index + 1));
      return "[[" + hubLink(path) + "|" + part + "]]";
    });
    return [
      "---",
      "type: category",
      'category: "' + name + '"',
      'category_path: "' + name + '"',
      "category_level: " + parts.length,
      'parent_category: "' + parentOf(name) + '"',
      "cssclasses:",
      "  - moji-index",
      "---",
      "",
      HUB_START,
      HUB_MARK,
      "",
      '<div class="mj-index-heading"><span class="mj-hub-crumb">'
        + crumbs.join(' <span class="mj-hub-sep">/</span> ') + "</span></div>",
      "",
      FENCE + "dataviewjs",
      'dv.view("' + HUB_VIEW + '", { category: ' + JSON.stringify(name) + " });",
      FENCE,
      "",
      HUB_END,
      ""
    ].join("\n");
  }

  let categoryMutationBusy = false;

  function errorText(error) {
    return error && error.message ? error.message : String(error);
  }

  const CATEGORY_STATE_KEY = "moji-category-tools-v1";
  const CATEGORY_FIELDS = ["category", "category_ref"];
  const clone = value => JSON.parse(JSON.stringify(value));
  const categoryState = loadCategoryState();

  function loadCategoryState() {
    const empty = { version: 1, recent: [], undo: null };
    try {
      const stored = app.loadLocalStorage ? app.loadLocalStorage(CATEGORY_STATE_KEY) : null;
      if (!stored || stored.version !== 1) return empty;
      empty.recent = Array.isArray(stored.recent)
        ? Array.from(new Set(stored.recent.filter(name => typeof name === "string" && !nameIssue(name)).map(canonicalName))).slice(0, 6) : [];
      const record = stored.undo;
      if (record && typeof record.target === "string" && !nameIssue(record.target)
        && Array.isArray(record.changes) && record.changes.length
        && record.changes.every(change => typeof change.path === "string" && change.path.endsWith(".md")
          && Array.isArray(change.before) && change.before.length === 2
          && CATEGORY_FIELDS.every(key => change.before.some(item => item.key === key && typeof item.present === "boolean")))) {
        empty.undo = clone(record);
      }
    } catch (error) {
      console.warn("墨记：分类使用记录未能读取", error);
    }
    return empty;
  }

  function saveCategoryState() {
    try {
      if (app.saveLocalStorage) app.saveLocalStorage(CATEGORY_STATE_KEY, clone(categoryState));
    } catch (error) {
      /* 不把本机偏好存储失败误报为日记写入失败；本次运行仍可撤销。 */
      console.warn("墨记：分类使用记录仅在本次运行有效", error);
    }
  }

  function confirmCategoryUndo(info) {
    return info.available && window.confirm("撤销上次归入「" + categoryLabel(info.target) + "」的 " + info.count + " 篇日记？只恢复分类，不覆盖正文。");
  }

  function categoryUndoInfo() {
    const record = categoryState.undo;
    return { available: !!record, count: record ? record.changes.length : 0, target: record ? record.target : "" };
  }

  function quickCategories(pages) {
    const available = new Set(categories(pages).filter(name => name !== HOLE));
    const recent = categoryState.recent.filter(name => available.has(name)).slice(0, 3);
    const frequent = Array.from(countByCategory(pages).entries())
      .filter(([name, count]) => count > 0 && available.has(name) && !recent.includes(name))
      .sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name]) => name);
    return { recent, frequent };
  }

  function structureChanged(from, to) {
    const remap = name => (isUnder(name, from) ? (to ? to + name.slice(from.length) : "") : name);
    categoryState.recent = Array.from(new Set(categoryState.recent.map(remap).filter(Boolean)));
    categoryState.undo = null;
    saveCategoryState();
    verifiedHubs.clear();

    const store = window.__MOJI_VIEW_STATE__;
    if (store && store.index) {
      Object.keys(store.index).forEach(key => {
        const item = store.index[key];
        if (!item || !item.category || !isUnder(item.category, from)) return;
        const next = remap(item.category);
        if (next) item.category = next;
        else {
          item.category = parentOf(from) || null;
          item.ownOnly = false;
        }
      });
    }
    if (store && store.home) {
      Object.keys(store.home).forEach(key => {
        const item = store.home[key];
        if (!item) return;
        if (Array.isArray(item.expanded)) {
          item.expanded = [...new Set(item.expanded.map(remap).filter(Boolean))];
        }
        if (item.category && isUnder(item.category, from)) {
          const nextCategory = remap(item.category);
          if (nextCategory) item.category = nextCategory;
          else {
            item.category = parentOf(from) || null;
            item.ownOnly = false;
          }
        }
        if (item.browse && isUnder(item.browse, from)) {
          item.browse = remap(item.browse) || parentOf(from) || "";
        }
      });
    }
  }

  async function moveToTrash(file) {
    if (app.fileManager?.trashFile) return app.fileManager.trashFile(file);
    if (app.vault.trash) return app.vault.trash(file, true);
    throw new Error("无法使用回收站，已停止删除");
  }

  /* 运行期失败逆序撤销；日记只恢复分类字段，避免覆盖正在编辑的正文。 */
  async function categoryTransaction(work) {
    if (categoryMutationBusy) throw new Error("分类正在保存，请稍后重试");
    categoryMutationBusy = true;
    const undo = [];
    const remembered = new Set();
    const created = new Set();
    const tx = {
      async remember(file) {
        if (remembered.has(file) || created.has(file)) return;
        await flushEditor(file);
        const raw = await app.vault.read(file);
        const originalPath = file.path;
        remembered.add(file);
        undo.push(async () => {
          const current = app.vault.getAbstractFileByPath(file.path);
          if (current && current !== file) throw new Error("恢复路径被占用：" + file.path);
          if (current) await app.vault.modify(current, raw);
          else await app.vault.create(originalPath, raw);
        });
      },
      created(file) {
        created.add(file);
        undo.push(async () => {
          const current = app.vault.getAbstractFileByPath(file.path);
          if (!current) return;
          if (current !== file || (current.children && current.children.length)) {
            throw new Error("新增路径已有其他内容，未回收：" + file.path);
          }
          await moveToTrash(file);
        });
      },
      async move(file, path) {
        await tx.remember(file);
        const originalPath = file.path;
        await app.fileManager.renameFile(file, path);
        undo.push(() => app.fileManager.renameFile(file, originalPath));
      },
      async fields(file, keys, update) {
        let previous;
        await withAutoTimeSuppressed(file, () => app.fileManager.processFrontMatter(file, data => {
          previous = keys.map(key => ({
            key, present: Object.prototype.hasOwnProperty.call(data, key),
            value: data[key] === undefined ? undefined : JSON.parse(JSON.stringify(data[key]))
          }));
          update(data);
        }));
        undo.push(() => withAutoTimeSuppressed(file, () => app.fileManager.processFrontMatter(file, data => {
          previous.forEach(item => {
            if (item.present) data[item.key] = item.value;
            else delete data[item.key];
          });
        })));
        return previous;
      }
    };
    try {
      return await work(tx);
    } catch (error) {
      const failures = [];
      for (const restore of undo.reverse()) {
        try { await restore(); } catch (failure) { failures.push(errorText(failure)); }
      }
      const detail = failures.length
        ? "；自动恢复不完整，请勿重复操作：" + failures.join("；")
        : undo.length ? "（已撤销本次更改）" : "";
      const failure = new Error("分类操作失败：" + errorText(error) + detail);
      failure.recoveryIncomplete = failures.length > 0;
      throw failure;
    } finally {
      categoryMutationBusy = false;
    }
  }

  async function ensureFolder(path, tx) {
    if (!path) return;
    const existing = app.vault.getAbstractFileByPath(path);
    if (existing) {
      if (!existing.children) throw new Error("目录路径被文件占用：" + path);
      return;
    }
    try {
      const folder = await app.vault.createFolder(path);
      if (tx) tx.created(folder);
    } catch (err) {
      if (!app.vault.getAbstractFileByPath(path)?.children) throw err;
    }
  }

  async function ensureHubFolders(name, tx) {
    const parts = splitPath(name);
    parts.pop();
    let current = HUB_DIR.replace(/\/+$/, "");
    for (const part of parts) {
      current += SEP + part;
      await ensureFolder(current, tx);
    }
  }

  function managedHubContent(raw, name) {
    const generated = hubText(name);
    const block = generated.slice(generated.indexOf(HUB_START)).trimEnd();
    const start = raw.indexOf(HUB_START);
    const end = raw.indexOf(HUB_END);
    if (start >= 0 || end >= 0) {
      if (start < 0 || end < start || raw.indexOf(HUB_START, start + HUB_START.length) >= 0
        || raw.indexOf(HUB_END, end + HUB_END.length) >= 0) {
        throw new Error("分类页的自动区域标记不完整，已停止覆盖");
      }
      return raw.slice(0, start) + block + raw.slice(end + HUB_END.length);
    }
    /* v3 只替换已知的生成区，区前区后的文字及属性保持不动。 */
    const legacy = /<!-- moji-hub:v[123] -->\s*<div class="mj-index-heading">[^\r\n]*<\/div>\s*```dataview[^\r\n]*\r?\n[\s\S]*?\r?\n```/;
    if (legacy.test(raw)) return raw.replace(legacy, () => block);
    if (/<!-- moji-hub:v\d+ -->/.test(raw)) {
      throw new Error("无法识别旧分类页的自动区域，已保留原文，请先检查该页面");
    }
    return raw.trimEnd() + "\n\n" + block + "\n";
  }

  async function writeHub(name, tx) {
    if (categoryMutationBusy && !tx) throw new Error("分类正在保存，请稍后重试");
    await ensureHubFolders(name, tx);
    const path = hubPath(name);
    const existing = app.vault.getAbstractFileByPath(path);
    if (!existing) {
      const file = await app.vault.create(path, hubText(name));
      if (tx) tx.created(file);
      return file;
    }
    if (existing.extension !== "md") throw new Error("分类页路径被占用：" + path);
    await flushEditor(existing);
    managedHubContent(await app.vault.read(existing), name); // 先校验标记，避免半写入。
    if (tx) await tx.remember(existing);
    await app.fileManager.processFrontMatter(existing, data => {
      data.type = "category";
      data.category = name;
      data.category_path = name;
      data.category_level = depthOf(name);
      data.parent_category = parentOf(name);
      const classes = Array.isArray(data.cssclasses) ? data.cssclasses.slice()
        : String(data.cssclasses || "").split(/\s+/).filter(Boolean);
      if (!classes.includes("moji-index")) classes.push("moji-index");
      data.cssclasses = classes;
    });
    await app.vault.process(existing, raw => managedHubContent(raw, name));
    verifiedHubs.delete(path);
    return existing;
  }

  async function ensureHub(name, tx) {
    const path = hubPath(name);
    const existing = app.vault.getAbstractFileByPath(path);
    if (categoryMutationBusy && !tx) return existing;
    if (!existing) {
      verifiedHubs.delete(path);
      return writeHub(name, tx);
    }
    const stamp = existing.stat && typeof existing.stat.mtime === "number" ? existing.stat.mtime : null;
    if (!tx && stamp !== null && verifiedHubs.get(path) === stamp) return existing;
    const content = await app.vault.read(existing);
    if (!content.includes(HUB_MARK) || !content.includes(HUB_START) || !content.includes(HUB_END)) {
      verifiedHubs.delete(path);
      return writeHub(name, tx);
    }
    if (stamp !== null) verifiedHubs.set(path, stamp);
    return existing;
  }

  async function cleanupFolders(name) {
    const parts = splitPath(name);
    while (parts.length) {
      const path = HUB_DIR.replace(/\/+$/, "") + SEP + parts.join(SEP);
      const folder = app.vault.getAbstractFileByPath(path);
      if (!folder || !folder.children || folder.children.length) return;
      try {
        await moveToTrash(folder);
      } catch (err) {
        return;
      }
      parts.pop();
    }
  }

  async function saveCategories(list, tx) {
    const ordered = sortCategories((list || []).filter(name => name && name !== HOLE));
    ordered.push(HOLE);
    const file = configFile();
    if (!file) throw new Error("找不到分类配置，已停止保存");
    for (const name of ordered) await ensureHub(name, tx);
    const update = data => { data.categories = ordered; };
    if (tx) await tx.fields(file, ["categories"], update);
    else await app.fileManager.processFrontMatter(file, update);
    return ordered;
  }

  /* 先把编辑器缓冲区落盘，避免 processFrontMatter 抢写正在输入的内容 */
  async function flushEditor(file) {
    if (!file) return;
    try {
      const ws = app && app.workspace;
      const leaf = ws && (typeof ws.getMostRecentLeaf === "function" ? ws.getMostRecentLeaf() : ws.activeLeaf);
      const view = leaf && leaf.view;
      if (view && view.file && view.file.path === file.path && view.editor && typeof view.editor.save === "function") {
        await view.editor.save();
      }
    } catch (err) {
      /* 拿不到编辑器就跳过 */
    }
  }

  async function writeCategory(pageOrFile, name, tx) {
    if (categoryMutationBusy && !tx) throw new Error("分类正在保存，请稍后重试");
    const target = canonicalName(name);
    const issue = nameIssue(name);
    if (issue) throw new Error(issue);
    const file = pageOrFile && pageOrFile.file
      ? app.vault.getAbstractFileByPath(pageOrFile.file.path)
      : pageOrFile;
    if (!file) throw new Error("日记已不存在，未保存分类");
    await ensureHub(target, tx);
    await flushEditor(file);
    const update = data => {
      data.category = target;
      data.category_ref = "[[" + hubLink(target) + "|" + categoryLabel(target) + "]]";
    };
    const previous = await tx.fields(file, CATEGORY_FIELDS, update);
    return { path: file.path, before: previous };
  }

  function diaryFiles(items) {
    if (!Array.isArray(items) || !items.length) throw new Error("请先选择日记");
    const files = new Map();
    for (const item of items) {
      const path = typeof item === "string" ? item : item && (item.file ? item.file.path : item.path);
      const file = path ? app.vault.getAbstractFileByPath(path) : null;
      if (!file || file.extension !== "md") throw new Error("日记已不存在：" + (path || "未知路径"));
      const front = app.metadataCache.getFileCache(file)?.frontmatter;
      if (!front || front.type !== "diary") throw new Error("所选文件不是日记：" + path);
      files.set(path, file);
    }
    return Array.from(files.values());
  }

  async function applyCategoryChange(items, name, requireExisting) {
    const target = canonicalName(name);
    const issue = nameIssue(name);
    if (issue) throw new Error(issue);
    if (requireExisting && !categories(allPages()).includes(target)) throw new Error("目标分类已不存在，请重新选择");
    let changes;
    try {
      changes = await categoryTransaction(async tx => {
        const files = diaryFiles(items); // 所有路径先预检，避免选中已删除笔记时部分写入。
        const output = [];
        for (const file of files) {
          const change = await writeCategory(file, target, tx);
          const expected = { category: target, category_ref: "[[" + hubLink(target) + "|" + categoryLabel(target) + "]]" };
          if (change.before.some(field => !field.present || field.value !== expected[field.key])) output.push(change);
        }
        return output;
      });
    } catch (error) {
      if (error.recoveryIncomplete) { categoryState.undo = null; saveCategoryState(); }
      throw error;
    }
    if (changes.length) {
      categoryState.undo = { target, changes };
      if (target !== HOLE) categoryState.recent = [target, ...categoryState.recent.filter(item => item !== target)].slice(0, 6);
      saveCategoryState();
      refresh();
    }
    return { changed: changes.length };
  }

  async function setCategory(pageOrFile, name, tx) {
    if (tx) await writeCategory(pageOrFile, name, tx);
    else await applyCategoryChange([pageOrFile], name, false);
    return true;
  }

  async function batchSetCategory(items, name) {
    return applyCategoryChange(items, name, true);
  }

  async function undoLastCategoryChange() {
    const record = categoryState.undo;
    if (!record) throw new Error("没有可撤销的归类操作");
    try {
      await categoryTransaction(async tx => {
        if (categoryState.undo !== record) throw new Error("撤销记录已变化，请刷新后重试");
        const files = diaryFiles(record.changes.map(change => change.path));
        for (let index = 0; index < files.length; index += 1) {
          await flushEditor(files[index]);
          await tx.fields(files[index], CATEGORY_FIELDS, data => {
            const expectedRef = "[[" + hubLink(record.target) + "|" + categoryLabel(record.target) + "]]";
            if (data.category !== record.target || data.category_ref !== expectedRef) {
              throw new Error("日记分类已被另行修改，未覆盖：" + files[index].path);
            }
            record.changes[index].before.forEach(field => {
              if (field.present) data[field.key] = field.value;
              else delete data[field.key];
            });
          });
        }
      });
    } catch (error) {
      if (error.recoveryIncomplete) { categoryState.undo = null; saveCategoryState(); }
      throw error;
    }
    categoryState.undo = null;
    saveCategoryState();
    refresh();
    return { changed: record.changes.length };
  }

  /* parent 为空时 rawName 可以自带层级（工作/会议）；parent 有值时按父级拼接 */
  async function addCategory(rawName, pages, parent) {
    const base = canonicalName(parent);
    const raw = String(rawName === null || rawName === undefined ? "" : rawName).trim();
    const name = base && raw.indexOf(SEP) < 0 ? canonicalName(base + SEP + raw) : canonicalName(raw);
    const issue = nameIssue(raw) || nameIssue(name);
    if (issue) return { ok: false, error: issue };
    try {
      const result = await categoryTransaction(async tx => {
        const current = categories(pages);
        if (current.includes(name)) return { ok: false, error: "分类已存在" };
        const next = current.filter(item => item !== HOLE).concat([name]);
        const list = await saveCategories(next, tx);
        return { ok: true, list, name };
      });
      if (result.ok) refresh();
      return result;
    } catch (error) {
      return { ok: false, error: errorText(error) };
    }
  }

  async function renameCategory(oldName, rawName, pages) {
    const from = canonicalName(oldName);
    const raw = String(rawName === null || rawName === undefined ? "" : rawName).trim();
    if (!from || from === HOLE) return { ok: false, error: "\u672a\u5206\u7c7b\u4e0d\u53ef\u6539\u540d" };
    const name = raw.indexOf(SEP) >= 0 ? canonicalName(raw) : canonicalName(joinPath([parentOf(from), raw]));
    const issue = nameIssue(raw) || nameIssue(name);
    if (issue) return { ok: false, error: issue };
    try {
      const result = await categoryTransaction(async tx => {
        const current = categories(pages);
        if (!current.includes(from)) return { ok: false, error: "分类已不存在，请刷新后重试" };
        if (name === from) return { ok: true, list: current };
        if (current.indexOf(name) >= 0) return { ok: false, error: "\u5df2\u6709\u540c\u540d\u5206\u7c7b" };
        if (isUnder(name, from) || isUnder(from, name)) return { ok: false, error: "\u4e0d\u80fd\u79fb\u52a8\u5230\u81ea\u8eab\u6216\u5b50\u5206\u7c7b\u4e0b" };

        const affected = current.filter(item => isUnder(item, from));
        const remap = item => name + item.slice(from.length);

        /* 整棵子树先校验，再执行任何写入或搬家。 */
        for (const item of affected) {
          const target = remap(item);
          const problem = nameIssue(target);
          if (problem) return { ok: false, error: categoryLabel(target) + "：" + problem };
          if (app.vault.getAbstractFileByPath(hubPath(target))) {
            return { ok: false, error: "目标分类页已存在，未覆盖：" + hubPath(target) };
          }
        }

        /* 1. 分类页按新路径搬家，深层的先建目录 */
        for (const item of affected.slice().sort((a, b) => depthOf(a) - depthOf(b))) {
          const target = remap(item);
          await ensureHubFolders(target, tx);
          const sourceHub = app.vault.getAbstractFileByPath(hubPath(item));
          if (sourceHub) await tx.move(sourceHub, hubPath(target));
        }

        /* 2. 日记分类（含子分类）改到新路径 */
        for (const page of (pages || []).filter(item => isUnder(canonicalName(item && item.category), from))) {
          await setCategory(page, remap(canonicalName(page.category)), tx);
        }

        /* 3. 配置清单与分类页内容 */
        const list = await saveCategories(current.map(item => (isUnder(item, from) ? remap(item) : item)), tx);
        for (const item of affected.map(remap)) {
          await writeHub(item, tx);
        }
        return { ok: true, list };
      });
      if (result.ok) {
        if (name !== from) structureChanged(from, name);
        await cleanupFolders(from);
        refresh();
      }
      return result;
    } catch (error) {
      return { ok: false, error: errorText(error) };
    }
  }

  async function removeCategory(name, pages) {
    const target = canonicalName(name);
    if (!target || target === HOLE) return false;
    const result = await categoryTransaction(async tx => {
      const current = categories(pages);
      const victims = current.filter(item => isUnder(item, target));
      const descendants = victims.filter(item => item !== target);
      const affected = (pages || []).filter(page => isUnder(canonicalName(page && page.category), target));
      const message = "\u5220\u9664\u5206\u7c7b\u201c" + categoryLabel(target) + "\u201d\uff1f"
        + (descendants.length ? "\u5176\u4e0b " + descendants.length + " \u4e2a\u5b50\u5206\u7c7b\u4e00\u5e76\u5220\u9664\u3002" : "")
        + (affected.length ? affected.length + " \u7bc7\u65e5\u8bb0\u5c06\u79fb\u5230\u201c\u672a\u5206\u7c7b\u201d\u3002" : "");
      if (!window.confirm(message)) return false;
      for (const page of affected) await setCategory(page, HOLE, tx);
      for (const item of victims.slice().sort((a, b) => depthOf(b) - depthOf(a))) {
        const hub = app.vault.getAbstractFileByPath(hubPath(item));
        if (hub) {
          await tx.remember(hub);
          await moveToTrash(hub);
        }
      }
      await saveCategories(current.filter(item => !isUnder(item, target)), tx);
      return true;
    });
    if (result) {
      structureChanged(target, "");
      await cleanupFolders(target);
      refresh();
    }
    return result;
  }

  async function deleteDiary(page) {
    const file = page && page.file ? app.vault.getAbstractFileByPath(page.file.path) : null;
    if (!file) return false;
    const label = page.file.name;
    if (!window.confirm("\u5220\u9664\u201c" + label + "\u201d\uff1f")) return false;
    try {
      await moveToTrash(file);
      excerptCache.delete(file.path);
      return true;
    } catch (err) {
      notify("日记未删除：" + errorText(err));
      return false;
    }
  }

  /* ---------- 右键 / 移动端长按操作菜单 ---------- */

  let activeMenu = null;
  let activeMenuBackdrop = null;
  let activeMenuCleanup = null;

  function closeMenu() {
    if (activeMenuCleanup) {
      activeMenuCleanup();
      activeMenuCleanup = null;
    }
    if (activeMenuBackdrop) {
      activeMenuBackdrop.remove();
      activeMenuBackdrop = null;
    }
    if (activeMenu) {
      activeMenu.remove();
      activeMenu = null;
    }
  }

  function showPageMenu(event, page, list, initialMode) {
    event.preventDefault();
    event.stopPropagation();
    closeMenu();

    const rawList = Array.isArray(list) && list.length ? list : categories([]);
    const collected = [];
    rawList.forEach(value => {
      const path = canonicalName(value);
      if (path && collected.indexOf(path) < 0) collected.push(path);
    });
    collected.slice().forEach(path => {
      let parent = parentOf(path);
      while (parent) {
        if (collected.indexOf(parent) < 0) collected.push(parent);
        parent = parentOf(parent);
      }
    });
    const allPaths = sortCategories(collected).filter(path => path !== HOLE);
    allPaths.push(HOLE);

    const childrenOf = parent => {
      const kids = allPaths.filter(path => parentOf(path) === parent);
      if (!parent) kids.sort((a, b) => (a === HOLE ? 1 : 0) - (b === HOLE ? 1 : 0));
      return kids;
    };
    const hasChildren = path => allPaths.some(item => parentOf(item) === path);

    const current = canonicalName(page && page.category) || HOLE;
    const anchorX = Number(event && event.clientX) || 12;
    const anchorY = Number(event && event.clientY) || 12;
    const menu = el("div", "mj-context-menu");
    menu.setAttribute("role", "menu");
    menu.addEventListener("click", clickEvent => clickEvent.stopPropagation());

    // 切换横竖屏时只调整定位和遮罩，不重建菜单、搜索框或层级。
    const backdrop = el("div", "mj-sheet-backdrop");
    backdrop.addEventListener("click", clickEvent => {
      clickEvent.preventDefault();
      clickEvent.stopPropagation();
      closeMenu();
    });

    let mode = initialMode === "category" ? "category" : "root";
    let browse = "";
    let searchValue = "";

    function reposition() {
      const vp = visibleViewport();
      const sheet = isCompactViewport(vp);
      const margin = 12;
      menu.classList.toggle("is-sheet", sheet);
      if (sheet) {
        if (!backdrop.parentNode) {
          document.body.insertBefore(backdrop, menu);
          activeMenuBackdrop = backdrop;
        }
        const width = Math.min(540, vp.width);
        menu.style.width = width + "px";
        menu.style.maxWidth = width + "px";
        menu.style.left = vp.left + (vp.width - width) / 2 + "px";
        menu.style.top = "";
        menu.style.bottom = vp.bottomInset + "px";
        menu.style.maxHeight = Math.max(0, Math.min(vp.height - margin, Math.max(180, Math.floor(vp.height * .72)))) + "px";
        return;
      }
      if (backdrop.parentNode) {
        backdrop.remove();
        activeMenuBackdrop = null;
      }
      menu.style.bottom = "";
      menu.style.width = "";
      menu.style.maxWidth = "";
      menu.style.maxHeight = Math.max(0, vp.height - margin * 2) + "px";
      const width = menu.offsetWidth || 196;
      const height = menu.offsetHeight || 120;
      const maxX = vp.left + vp.width - width - margin;
      const maxY = vp.top + vp.height - height - margin;
      menu.style.left = Math.max(vp.left + margin, Math.min(anchorX, maxX)) + "px";
      menu.style.top = Math.max(vp.top + margin, Math.min(anchorY, maxY)) + "px";
    }

    async function moveTo(path) {
      closeMenu();
      try {
        await setCategory(page, path);
        refresh();
      } catch (error) {
        console.error("墨记：移动分类失败", error);
        notify("移动分类失败：" + errorText(error));
      }
    }

    function renderRoot() {
      menu.replaceChildren();
      menu.classList.remove("is-category-view");

      const moveItem = el("button", "mj-context-item mj-context-sub");
      moveItem.type = "button";
      moveItem.dataset.action = "move";
      moveItem.appendChild(el("span", "mj-context-label", "移动到分类"));
      const hint = el("span", "mj-context-hint", leafOf(current) + " ›");
      hint.title = categoryLabel(current);
      moveItem.appendChild(hint);
      moveItem.addEventListener("click", clickEvent => {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
        mode = "category";
        browse = "";
        searchValue = "";
        renderCategories();
      });
      menu.appendChild(moveItem);

      menu.appendChild(el("div", "mj-context-divider"));

      const remove = el("button", "mj-context-item is-danger", "\u5220\u9664");
      remove.type = "button";
      remove.dataset.action = "delete";
      remove.addEventListener("click", async clickEvent => {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
        closeMenu();
        if (await deleteDiary(page)) refresh();
      });
      menu.appendChild(remove);

      reposition();
    }

    function renderCategories(keepSearchFocus) {
      menu.replaceChildren();
      menu.classList.add("is-category-view");

      const nav = el("div", "mj-context-nav");
      const up = browse ? parentOf(browse) : "";
      const back = el("button", "mj-context-back", browse ? "‹ " + (up ? leafOf(up) : "顶层") : "‹ 返回");
      back.type = "button";
      back.addEventListener("click", clickEvent => {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
        if (browse) {
          browse = up;
          renderCategories();
        } else {
          mode = "root";
          searchValue = "";
          renderRoot();
        }
      });
      nav.appendChild(back);

      const title = el("span", "mj-context-title", browse ? leafOf(browse) : "移动到分类");
      title.title = browse ? categoryLabel(browse) : "移动到分类";
      nav.appendChild(title);
      menu.appendChild(nav);

      let searchInput = null;
      if (allPaths.length > 6) {
        searchInput = el("input", "mj-context-search");
        searchInput.type = "search";
        searchInput.placeholder = "搜索分类…";
        searchInput.setAttribute("aria-label", "搜索目标分类");
        searchInput.value = searchValue;
        menu.appendChild(searchInput);
      }

      const listBox = el("div", "mj-context-list");
      menu.appendChild(listBox);

      const paintList = () => {
        listBox.replaceChildren();
        const query = categorySearchKey(searchValue);

        if (query) {
          const hits = allPaths.filter(path => categorySearchKey(path).includes(query));
          if (!hits.length) {
            listBox.appendChild(el("div", "mj-context-empty", "没有匹配的分类"));
            reposition();
            return;
          }
          hits.forEach(path => {
            const item = el("button", "mj-context-item", categoryLabel(path));
            item.type = "button";
            item.dataset.category = path;
            item.title = categoryLabel(path);
            if (path === current) item.classList.add("is-current");
            item.addEventListener("click", clickEvent => {
              clickEvent.preventDefault();
              clickEvent.stopPropagation();
              moveTo(path);
            });
            listBox.appendChild(item);
          });
          reposition();
          return;
        }

        if (browse) {
          const selfItem = el("button", "mj-context-item mj-context-self", "归入「" + leafOf(browse) + "」");
          selfItem.type = "button";
          selfItem.dataset.category = browse;
          selfItem.title = categoryLabel(browse);
          if (browse === current) selfItem.classList.add("is-current");
          selfItem.addEventListener("click", clickEvent => {
            clickEvent.preventDefault();
            clickEvent.stopPropagation();
            moveTo(browse);
          });
          listBox.appendChild(selfItem);
          listBox.appendChild(el("div", "mj-context-divider"));
        }

        const kids = childrenOf(browse);
        kids.forEach(path => {
          const isParent = hasChildren(path);
          if (!isParent) {
            const item = el("button", "mj-context-item", leafOf(path));
            item.type = "button";
            item.dataset.category = path;
            item.title = categoryLabel(path);
            if (path === current) item.classList.add("is-current");
            item.addEventListener("click", clickEvent => {
              clickEvent.preventDefault();
              clickEvent.stopPropagation();
              moveTo(path);
            });
            listBox.appendChild(item);
            return;
          }

          const row = el("div", "mj-context-branch");
          const pickBtn = el("button", "mj-context-item mj-context-pick", leafOf(path));
          pickBtn.type = "button";
          pickBtn.dataset.category = path;
          pickBtn.title = "移动到「" + categoryLabel(path) + "」";
          if (path === current) pickBtn.classList.add("is-current");
          else if (isUnder(current, path)) pickBtn.classList.add("is-ancestor-current");
          pickBtn.addEventListener("click", clickEvent => {
            clickEvent.preventDefault();
            clickEvent.stopPropagation();
            moveTo(path);
          });

          const enterBtn = el("button", "mj-context-enter", "›");
          enterBtn.type = "button";
          enterBtn.dataset.enter = path;
          enterBtn.title = "查看「" + leafOf(path) + "」的子分类";
          enterBtn.setAttribute("aria-label", "查看「" + categoryLabel(path) + "」的子分类");
          enterBtn.addEventListener("click", clickEvent => {
            clickEvent.preventDefault();
            clickEvent.stopPropagation();
            browse = path;
            renderCategories();
          });

          row.append(pickBtn, enterBtn);
          listBox.appendChild(row);
        });
        reposition();
      };

      if (searchInput) {
        searchInput.addEventListener("input", () => {
          searchValue = searchInput.value;
          paintList();
        });
        searchInput.addEventListener("keydown", keyEvent => {
          if (keyEvent.key === "Escape") {
            keyEvent.preventDefault();
            keyEvent.stopPropagation();
            if (searchValue) {
              searchValue = "";
              searchInput.value = "";
              paintList();
            } else {
              closeMenu();
            }
            return;
          }
          if (keyEvent.key === "Enter") {
            const query = categorySearchKey(searchValue);
            if (!query) return;
            const hits = allPaths.filter(path => categorySearchKey(path).includes(query));
            if (!hits.length) return;
            keyEvent.preventDefault();
            keyEvent.stopPropagation();
            const exact = hits.find(path => categorySearchKey(path) === query || categorySearchKey(leafOf(path)) === query);
            moveTo(exact || hits[0]);
          }
        });
      }

      paintList();
      if (keepSearchFocus && searchInput && !isMobile()) searchInput.focus();
    }

    document.body.appendChild(menu);
    activeMenu = menu;
    if (mode === "category") renderCategories();
    else renderRoot();

    const onOutside = outsideEvent => {
      if (!menu.contains(outsideEvent.target)) closeMenu();
    };
    const onKeydown = keyEvent => {
      if (keyEvent.key === "Escape") closeMenu();
    };
    const onResize = () => reposition();
    const vv = window.visualViewport;
    const timer = window.setTimeout(() => {
      document.addEventListener("pointerdown", onOutside, true);
      document.addEventListener("click", onOutside);
      document.addEventListener("contextmenu", onOutside);
      document.addEventListener("keydown", onKeydown);
      window.addEventListener("resize", onResize);
      if (vv) {
        vv.addEventListener("resize", onResize);
        vv.addEventListener("scroll", onResize);
      }
    }, 0);

    activeMenuCleanup = () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", onOutside, true);
      document.removeEventListener("click", onOutside);
      document.removeEventListener("contextmenu", onOutside);
      document.removeEventListener("keydown", onKeydown);
      window.removeEventListener("resize", onResize);
      if (vv) {
        vv.removeEventListener("resize", onResize);
        vv.removeEventListener("scroll", onResize);
      }
    };
  }

  /* ---------- 数据 ---------- */

  function refresh() {
    try {
      app.commands.executeCommandById("dataview:dataview-force-refresh-views");
    } catch (err) {
      /* 刷新失败无碍 */
    }
  }

  function allPages() {
    let pages = [];
    try {
      pages = dv.pages('"' + DIARY_ROOT + '"').where(page => page.type === "diary").array();
    } catch (err) {
      pages = [];
    }
    return pages
      .filter(page => page && page.file && page.date)
      .sort((a, b) => pageKey(b).localeCompare(pageKey(a)));
  }

  function diaryText(now) {
    const dateText = now.toFormat("yyyy-MM-dd");
    const timeText = now.toFormat("HH:mm:ss");
    return [
      "---",
      "type: diary",
      "date: " + dateText,
      "week: " + now.toFormat("kkkk-'W'WW"),
      "weekday: " + weekdayLong(now),
      'time: "' + timeText + '"',
      "category: " + HOLE,
      'category_ref: "[[' + hubLink(HOLE) + "|" + HOLE + ']]"',
      "mood:",
      "weather:",
      "tags:",
      "  - \u65e5\u8bb0",
      "cover:",
      "cssclasses:",
      "  - moji-diary",
      "---",
      "",
      '<div class="mj-entry-meta">',
      '  <span class="mj-entry-date">' + now.toFormat("yyyy/MM/dd") + "</span>",
      '  <span class="mj-entry-time">' + timeText + "</span>",
      '  <span class="mj-entry-weekday">' + weekdayLong(now) + "</span>",
      "</div>",
      "",
      FENCE + "dataviewjs",
      'dv.view("' + PICKER_VIEW + '")',
      FENCE,
      "",
      ""
    ].join("\n");
  }

  async function createDiary() {
    const now = date("now");
    const year = now.toFormat("yyyy");
    const month = now.toFormat("MM");
    const folder = DIARY_ROOT + "/" + year + "/" + month;
    for (const path of [DIARY_ROOT + "/" + year, folder]) {
      if (!app.vault.getAbstractFileByPath(path)) await app.vault.createFolder(path);
    }
    const stamp = now.toFormat("yyyy-MM-dd-HHmmss");
    let target = folder + "/" + stamp + ".md";
    let suffix = 2;
    while (app.vault.getAbstractFileByPath(target)) {
      target = folder + "/" + stamp + "-" + suffix + ".md";
      suffix += 1;
    }
    const raw = diaryText(now);
    const file = await app.vault.create(target, raw);
    trackDraft(file, raw);
    const leaf = isMobile() ? app.workspace.getLeaf(false) : app.workspace.getLeaf("tab");
    try {
      await leaf.openFile(file);
      checkDrafts();
      if (!drafts.get(file)?.seen) forgetDraft(file);
      return file;
    } catch (error) {
      forgetDraft(file);
      throw error;
    }
  }

  const api = {
    KEY,
    VERSION,
    CONFIG_PATH,
    HUB_DIR,
    DIARY_ROOT,
    PICKER_VIEW,
    HOME_VIEW,
    INDEX_VIEW,
    HUB_VIEW,
    HOLE,
    FENCE,
    NAME_MAX,
    SEP,
    LEVEL_MAX,
    HUB_MARK,
    FALLBACK_CATEGORIES,
    WEEKDAYS_LONG,
    WEEKDAYS_SHORT,
    date,
    isoDate,
    pageDate,
    pageKey,
    formatTime,
    weekdayNumber,
    weekdayLong,
    weekdayShort,
    chineseMonth,
    isoWeek,
    diaryTimestampParts,
    applyDiaryTimestamp,
    syncDiaryTimestamp,
    flushPendingTimestamps,
    isMobile,
    isCompactViewport,
    visibleViewport,
    notify,
    display,
    excerpt,
    cachedPreview,
    loadPreviews,
    cachedExcerpt,
    clearCache,
    firstImage,
    resolveImage,
    el,
    link,
    createDiaryPager,
    existingCategory,
    searchCategoryNodes,
    confirmCategoryUndo,
    getViewStore,
    leafKey,
    buildDiaryRow,
    bindPageMenu,
    splitPath,
    joinPath,
    canonicalName,
    depthOf,
    parentOf,
    leafOf,
    categoryLabel,
    categorySearchKey,
    isUnder,
    nameIssue,
    configuredCategories,
    sortCategories,
    categories,
    countByCategory,
    categoryTree,
    flattenTree,
    categoryNodeMap,
    hubLink,
    hubPath,
    hubText,
    writeHub,
    ensureHub,
    ensureHubFolders,
    cleanupFolders,
    saveCategories,
    flushEditor,
    setCategory,
    batchSetCategory,
    undoLastCategoryChange,
    categoryUndoInfo,
    quickCategories,
    addCategory,
    renameCategory,
    removeCategory,
    deleteDiary,
    showPageMenu,
    closeMenu,
    refresh,
    allPages,
    diaryText,
    expectDiaryTemplate,
    createDiary
  };

  setupAutoTimestampWatcher();
  window[KEY] = api;
})();
