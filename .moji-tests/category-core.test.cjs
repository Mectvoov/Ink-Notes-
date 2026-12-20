const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../ink notes/脚本/moji-core.js'), 'utf8');
const ROOT = 'ink notes/分类/';
const CONFIG = 'ink notes/分类配置.md';

function frontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  const data = {};
  if (!match) return data;
  let key;
  for (const line of match[1].split('\n')) {
    if (/^\s+- /.test(line) && key) {
      if (!Array.isArray(data[key])) data[key] = [];
      data[key].push(line.trim().slice(2));
      continue;
    }
    const item = line.match(/^([^:]+):\s*(.*)$/);
    if (!item) continue;
    key = item[1];
    try { data[key] = JSON.parse(item[2]); } catch { data[key] = item[2]; }
  }
  return data;
}

async function fixture(names, flags = {}) {
  const storage = flags.storage || new Map();
  const files = new Map();
  const commands = [];
  const trashed = [];
  const put = (filePath, content) => {
    const f = { path: filePath, extension: 'md', content, fm: frontmatter(content) };
    files.set(filePath, f);
    return f;
  };
  const config = put(CONFIG, '---\ncategories: ' + JSON.stringify(names) + '\n---\n配置说明\n');
  let renames = 0;
  let modifyFailed = false;
  let diaryFailed = false;
  let trashFailed = false;
  const maybeFailModify = f => {
    if (f.path === flags.failModifyPath && !modifyFailed) {
      modifyFailed = true;
      throw Error('模拟分类页写入失败');
    }
  };
  const vaultListeners = new Map();
  const wsListeners = new Map();
  let activeFile = null;
  let processCount = 0;
  let readCount = 0;
  const emit = (map, name, ...args) => {
    for (const fn of (map.get(name) || [])) fn(...args);
  };
  const register = (map, name, fn) => {
    if (!map.has(name)) map.set(name, new Set());
    map.get(name).add(fn);
    return { map, name, fn };
  };
  const unregister = ref => {
    if (ref && ref.map) ref.map.get(ref.name)?.delete(ref.fn);
  };
  const mock = {
    loadLocalStorage: key => storage.get(key),
    saveLocalStorage: (key, value) => { storage.set(key, structuredClone(value)); },
    vault: {
      getAbstractFileByPath: p => files.get(p) || null,
      read: async f => { readCount += 1; return f.content; },
      cachedRead: async f => f.content,
      create: async (p, content) => {
        if (files.has(p)) throw Error('路径已占用');
        return put(p, content);
      },
      modify: async (f, content) => {
        maybeFailModify(f);
        f.content = content;
        f.fm = frontmatter(content);
        if (flags.emitModify) emit(vaultListeners, 'modify', f);
      },
      process: async (f, fn) => {
        maybeFailModify(f);
        processCount += 1;
        const next = fn(f.content);
        f.content = next;
        f.fm = frontmatter(next);
        if (flags.emitModify) emit(vaultListeners, 'modify', f);
      },
      on: (name, fn) => register(vaultListeners, name, fn),
      offref: unregister,
      createFolder: async p => {
        const folder = { path: p, children: [] };
        files.set(p, folder);
        return folder;
      },
      delete: async () => { throw Error('禁止永久删除'); }
    },
    fileManager: {
      processFrontMatter: async (f, fn) => {
        if (flags.failConfig && f === config) throw Error('模拟配置写入失败');
        if (f.path === flags.failDiaryPath && !diaryFailed) {
          diaryFailed = true;
          throw Error('模拟日记写入失败');
        }
        const fm = structuredClone(f.fm);
        fn(fm);
        const body = f.content.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
        f.content = '---\n' + Object.entries(fm).map(([k, v]) => k + ': ' + JSON.stringify(v)).join('\n') + '\n---\n' + body;
        f.fm = fm;
        if (flags.emitModify) emit(vaultListeners, 'modify', f);
      },
      renameFile: async (f, p) => {
        if (flags.failSecondRename && ++renames === 2) throw Error('模拟改名失败');
        if (files.has(p)) throw Error('目标已存在');
        files.delete(f.path);
        f.path = p;
        files.set(p, f);
      },
      trashFile: async f => {
        if (f.path === flags.failTrashPath && !trashFailed) {
          trashFailed = true;
          throw Error('模拟回收站失败');
        }
        trashed.push(f.path);
        files.delete(f.path);
      }
    },
    metadataCache: { getFileCache: f => ({ frontmatter: f.fm }) },
    commands: { executeCommandById: id => { commands.push(id); return id === 'dataview:dataview-force-refresh-views'; } },
    workspace: {
      on: (name, fn) => register(wsListeners, name, fn),
      offref: unregister,
      getActiveFile: () => activeFile
    }
  };
  const win = { confirm: () => true };
  const dv = { pages: () => ({ where: () => ({ array: () => [] }) }) };
  await new Function('app', 'dv', 'window', 'document', source.replace('(async () => {', 'return (async () => {'))(mock, dv, win, {});
  const M = win.__MOJI_CORE__;
  for (const name of names) put(ROOT + name + '.md', M.hubText(name));
  return {
    M, app: mock, dv, files, put, config, commands, trashed, storage, win,
    emitVault: (name, ...args) => emit(vaultListeners, name, ...args),
    emitWorkspace: (name, ...args) => emit(wsListeners, name, ...args),
    emitModify: f => emit(vaultListeners, 'modify', f),
    emitLeafChange: f => { activeFile = f; emit(wsListeners, 'active-leaf-change'); },
    setActiveFile: f => { activeFile = f; },
    getProcessCount: () => processCount,
    getReadCount: () => readCount,
    cleanup: () => { if (typeof win.__MOJI_MTIME_CLEANUP__ === 'function') win.__MOJI_MTIME_CLEANUP__(); }
  };
}

test('改名保留分类页的用户正文和额外属性', async () => {
  const f = await fixture(['工作', '未分类']);
  const hub = f.files.get(ROOT + '工作.md');
  hub.content = hub.content.replace('type: category', 'type: category\n备注: "自定义属性"') + '\n## 我的补充\n需要保留的正文\n';
  hub.fm = frontmatter(hub.content);
  const result = await f.M.renameCategory('工作', '事务', []);
  assert.equal(result.ok, true);
  const moved = f.files.get(ROOT + '事务.md');
  assert.match(moved.content, /需要保留的正文/);
  assert.equal(moved.fm.备注, '自定义属性');
  assert.equal(moved.fm.category, '事务');
  assert.match(moved.content, /dv\.view\("ink notes\/脚本\/分类页", \{ category: "事务" \}\)/);
});

test('旧版 v3 分类页安全升级并保留前后正文', async () => {
  const f = await fixture(['工作', '未分类']);
  const legacy = '---\ntype: category\ncategory: "工作"\ncustom: "保留"\n---\n前置文字\n<!-- moji-hub:v3 -->\n\n<div class="mj-index-heading">原来的路径</div>\n\n```dataview\nTABLE file.link\nFROM "ink notes/日记"\n```\n\n后置文字';
  f.put(ROOT + '工作.md', legacy);
  await f.M.ensureHub('工作');
  const hub = f.files.get(ROOT + '工作.md');
  assert.match(hub.content, /前置文字/);
  assert.match(hub.content, /后置文字/);
  assert.equal(hub.fm.custom, '保留');
  assert.match(hub.content, /moji-generated:start/);
  assert.equal((hub.content.match(/```dataview/g) || []).length, 1);
});

test('配置写入失败不能报成功，且回收新增分类页', async () => {
  const f = await fixture(['生活', '未分类'], { failConfig: true });
  const result = await f.M.addCategory('新类', []);
  assert.equal(result.ok, false);
  assert.match(result.error, /失败/);
  assert.equal(f.M.categories([]).includes('新类'), false);
  assert.equal(f.files.has(ROOT + '新类.md'), false);
});

test('改名第二步失败时恢复已搬动的分类页和配置', async () => {
  const f = await fixture(['工作', '工作/项目', '未分类'], { failSecondRename: true });
  const before = f.files.get(ROOT + '工作.md').content;
  const result = await f.M.renameCategory('工作', '事务', []);
  assert.equal(result.ok, false);
  assert.equal(f.files.get(ROOT + '工作.md')?.content, before);
  assert.equal(f.files.has(ROOT + '工作/项目.md'), true);
  assert.equal(f.files.has(ROOT + '事务.md'), false);
  assert.equal(f.config.fm.categories.includes('工作'), true);
});

test('日记中途写入失败恢复先前日记的分类字段和分类页', async () => {
  const f = await fixture(['工作', '未分类'], { failDiaryPath: 'b.md' });
  const a = f.put('a.md', '---\ntype: diary\ncategory: "工作"\n---\n正文 A');
  const b = f.put('b.md', '---\ntype: diary\ncategory: "工作"\n---\n正文 B');
  const pages = [a, b].map(file => ({ file: { path: file.path }, category: '工作' }));
  const result = await f.M.renameCategory('工作', '事务', pages);
  assert.equal(result.ok, false);
  assert.equal(a.fm.category, '工作');
  assert.equal(Object.hasOwn(a.fm, 'category_ref'), false);
  assert.match(a.content, /正文 A/);
  assert.equal(b.fm.category, '工作');
  assert.equal(f.files.has(ROOT + '工作.md'), true);
  assert.equal(f.files.has(ROOT + '事务.md'), false);
});

test('分类页写入失败也恢复已修改的日记及配置', async () => {
  const f = await fixture(['工作', '未分类'], { failModifyPath: ROOT + '事务.md' });
  const diary = f.put('a.md', '---\ntype: diary\ncategory: "工作"\n---\n原文');
  const result = await f.M.renameCategory('工作', '事务', [{ file: { path: 'a.md' }, category: '工作' }]);
  assert.equal(result.ok, false);
  assert.equal(diary.fm.category, '工作');
  assert.equal(f.config.fm.categories.includes('工作'), true);
  assert.equal(f.files.has(ROOT + '事务.md'), false);
});

test('移动父分类前检查全部后代的层级', async () => {
  const f = await fixture(['甲', '甲/乙', '甲/乙/丙', '甲/乙/丙/丁', '未分类']);
  const result = await f.M.renameCategory('甲', '新/甲', []);
  assert.equal(result.ok, false);
  assert.match(result.error, /4|四|层级/);
  assert.equal(f.files.has(ROOT + '甲.md'), true);
  assert.equal(f.files.has(ROOT + '新/甲.md'), false);
});

test('刷新调用已注册的 Dataview 命令', async () => {
  const f = await fixture(['未分类']);
  f.M.refresh();
  assert.equal(f.commands[0], 'dataview:dataview-force-refresh-views');
});

test('界面展示的路径和紧凑路径使用相同搜索规则', async () => {
  const f = await fixture(['工作', '工作/AI', '未分类']);
  assert.equal(f.M.categorySearchKey(' 工作 / AI '), f.M.categorySearchKey('工作/ai'));
});

test('目标路径有其他笔记时拒绝改名而不覆盖', async () => {
  const f = await fixture(['工作', '未分类']);
  f.put(ROOT + '事务.md', '# 私人笔记\n不可覆盖');
  const result = await f.M.renameCategory('工作', '事务', []);
  assert.equal(result.ok, false);
  assert.match(f.files.get(ROOT + '事务.md').content, /不可覆盖/);
  assert.equal(f.files.has(ROOT + '工作.md'), true);
});

test('删除中途失败时恢复被回收的分类页和日记分类', async () => {
  const f = await fixture(['工作', '工作/项目', '未分类'], { failTrashPath: ROOT + '工作.md' });
  const diary = f.put('a.md', '---\ntype: diary\ncategory: "工作/项目"\n---\n保留正文');
  await assert.rejects(() => f.M.removeCategory('工作', [{ file: { path: 'a.md' }, category: '工作/项目' }]));
  assert.equal(diary.fm.category, '工作/项目');
  assert.equal(f.files.has(ROOT + '工作.md'), true);
  assert.equal(f.files.has(ROOT + '工作/项目.md'), true);
  assert.equal(f.config.fm.categories.includes('工作'), true);
});

test('正常改名连同后代一起更新，分类页仍仅有一段自动内容', async () => {
  const f = await fixture(['工作', '工作/项目', '未分类']);
  const diary = f.put('a.md', '---\ntype: diary\ncategory: "工作/项目"\n---\n正文');
  const result = await f.M.renameCategory('工作', '事务', [{ file: { path: 'a.md' }, category: '工作/项目' }]);
  assert.equal(result.ok, true);
  assert.equal(diary.fm.category, '事务/项目');
  assert.deepEqual(f.config.fm.categories, ['事务', '事务/项目', '未分类']);
  const raw = f.files.get(ROOT + '事务/项目.md').content;
  assert.equal((raw.match(/```dataview/g) || []).length, 1);
});

test('单篇归类可以撤销，并恢复原来缺失的字段而不覆盖正文', async () => {
  const f = await fixture(['工作', '生活', '未分类']);
  const diary = f.put('a.md', '---\ntype: diary\n---\n原始正文');
  await f.M.setCategory(diary, '工作');
  assert.equal(f.M.categoryUndoInfo().count, 1);
  diary.content += '\n归类后继续写的内容';
  const result = await f.M.undoLastCategoryChange();
  assert.equal(result.changed, 1);
  assert.equal(Object.hasOwn(diary.fm, 'category'), false);
  assert.equal(Object.hasOwn(diary.fm, 'category_ref'), false);
  assert.match(diary.content, /归类后继续写的内容/);
  assert.equal(f.M.categoryUndoInfo().available, false);
});

test('批量归类去重，作为一次操作整体撤销', async () => {
  const f = await fixture(['工作', '生活', '未分类']);
  const a = f.put('a.md', '---\ntype: diary\ncategory: "生活"\n---\nA');
  const b = f.put('b.md', '---\ntype: diary\ncategory: "未分类"\n---\nB');
  const result = await f.M.batchSetCategory([a, b, a], '工作');
  assert.equal(result.changed, 2);
  assert.equal(f.M.categoryUndoInfo().count, 2);
  assert.equal(a.fm.category, '工作');
  assert.equal(b.fm.category, '工作');
  await f.M.undoLastCategoryChange();
  assert.equal(a.fm.category, '生活');
  assert.equal(b.fm.category, '未分类');
});

test('批量中途失败全部恢复，保留上一次成功归类的撤销记录', async () => {
  const f = await fixture(['工作', '生活', '未分类'], { failDiaryPath: 'b.md' });
  const a = f.put('a.md', '---\ntype: diary\ncategory: "生活"\n---\nA');
  const b = f.put('b.md', '---\ntype: diary\ncategory: "生活"\n---\nB');
  await f.M.setCategory(a, '工作');
  await assert.rejects(() => f.M.batchSetCategory([a, b], '未分类'));
  assert.equal(a.fm.category, '工作');
  assert.equal(b.fm.category, '生活');
  assert.equal(f.M.categoryUndoInfo().target, '工作');
  assert.equal(f.M.categoryUndoInfo().count, 1);
});

test('撤销发现某篇分类已被另行修改时，不覆盖它并回滚前面的撤销', async () => {
  const f = await fixture(['工作', '生活', '未分类']);
  const a = f.put('a.md', '---\ntype: diary\ncategory: "生活"\n---\nA');
  const b = f.put('b.md', '---\ntype: diary\ncategory: "生活"\n---\nB');
  await f.M.batchSetCategory([a, b], '工作');
  b.fm.category = '未分类';
  await assert.rejects(() => f.M.undoLastCategoryChange(), /修改|变化/);
  assert.equal(a.fm.category, '工作');
  assert.equal(b.fm.category, '未分类');
  assert.equal(f.M.categoryUndoInfo().available, true);
});

test('撤销记录可以在重新载入核心后恢复', async () => {
  const f = await fixture(['工作', '生活', '未分类']);
  const diary = f.put('a.md', '---\ntype: diary\ncategory: "生活"\n---\n正文');
  await f.M.setCategory(diary, '工作');
  const reloaded = await fixture(['工作', '生活', '未分类'], { storage: f.storage });
  const copy = reloaded.put('a.md', diary.content);
  assert.equal(reloaded.M.categoryUndoInfo().available, true);
  await reloaded.M.undoLastCategoryChange();
  assert.equal(copy.fm.category, '生活');
});

test('最近分类按使用顺序去重，常用分类按篇数排序且排除未分类', async () => {
  const f = await fixture(['工作', '生活', '学习', '未分类']);
  const diary = f.put('a.md', '---\ntype: diary\ncategory: "未分类"\n---\n正文');
  await f.M.setCategory(diary, '工作');
  await f.M.setCategory(diary, '生活');
  await f.M.setCategory(diary, '工作');
  const quick = f.M.quickCategories([{ category: '学习' }, { category: '学习' }, { category: '未分类' }]);
  assert.deepEqual(quick.recent.slice(0, 2), ['工作', '生活']);
  assert.equal(quick.frequent[0], '学习');
  assert.equal(quick.frequent.includes('未分类'), false);
});

test('分类结构改变后清除旧撤销，最近分类随改名更新', async () => {
  const f = await fixture(['工作', '生活', '未分类']);
  const diary = f.put('a.md', '---\ntype: diary\ncategory: "生活"\n---\n正文');
  await f.M.setCategory(diary, '工作');
  const result = await f.M.renameCategory('工作', '事务', [{ file: { path: 'a.md' }, category: '工作' }]);
  assert.equal(result.ok, true);
  assert.equal(f.M.categoryUndoInfo().available, false);
  assert.equal(f.M.quickCategories([]).recent[0], '事务');
});

test('批量归类预检缺失笔记，不先写入其余日记', async () => {
  const f = await fixture(['工作', '生活', '未分类']);
  const a = f.put('a.md', '---\ntype: diary\ncategory: "生活"\n---\nA');
  await assert.rejects(() => f.M.batchSetCategory([a, { path: 'missing.md' }], '工作'));
  assert.equal(a.fm.category, '生活');
  assert.equal(f.M.categoryUndoInfo().available, false);
  f.cleanup();
});

test('applyDiaryTimestamp 同步更新日期、周、星期、时间及头部块并保留正文与非日记文件', async () => {
  const f = await fixture(['生活', '未分类']);
  try {
    assert.equal(f.M.isoWeek(new Date(2026, 10, 28, 10, 18, 43)), '2026-W48');
    assert.equal(f.M.isoWeek(new Date(2025, 11, 29, 8, 0, 0)), '2026-W01');
    assert.equal(f.M.isoWeek(new Date(2021, 0, 1, 8, 0, 0)), '2020-W53');

    const raw = [
      '---',
      'type: diary',
      'date: 2026-11-28',
      'week: 2026-W48',
      'weekday: 星期六',
      'time: "10:18:43"',
      'category: 生活',
      'mood: 平静',
      '---',
      '',
      '<div class="mj-entry-meta">',
      '  <span class="mj-entry-date">2026/11/28</span>',
      '  <span class="mj-entry-time">10:18:43</span>',
      '  <span class="mj-entry-weekday">星期六</span>',
      '</div>',
      '',
      '正文内容',
      '```html',
      '<div class="mj-entry-meta"><span class="mj-entry-date">示例不变</span></div>',
      '```'
    ].join('\n');

    const updated = f.M.applyDiaryTimestamp(raw, new Date(2026, 11, 5, 15, 6, 7).getTime());
    assert.match(updated, /^date: 2026-12-05$/m);
    assert.match(updated, /^week: 2026-W49$/m);
    assert.match(updated, /^weekday: 星期六$/m);
    assert.match(updated, /^time: "15:06:07"$/m);
    assert.match(updated, /^category: 生活$/m);
    assert.match(updated, /^mood: 平静$/m);
    assert.ok(updated.includes('<span class="mj-entry-date">2026/12/05</span>'));
    assert.ok(updated.includes('<span class="mj-entry-time">15:06:07</span>'));
    assert.ok(updated.includes('<span class="mj-entry-date">示例不变</span>'));
    assert.equal(f.M.applyDiaryTimestamp(updated, new Date(2026, 11, 5, 15, 6, 7).getTime()), updated);

    const nonDiary = '---\ntype: category\ndate: 2026-11-28\n---\n内容';
    assert.equal(f.M.applyDiaryTimestamp(nonDiary, new Date(2026, 11, 5, 15, 6, 7).getTime()), nonDiary);
  } finally { f.cleanup(); }
});

test('日记编辑后按修改时间自动同步，切页立即刷新且自身写入不死循环', async () => {
  const f = await fixture(['生活', '未分类'], { emitModify: true });
  try {
    const path = 'ink notes/日记/2026/11/2026-11-28-101843.md';
    const diary = f.put(path, [
      '---',
      'type: diary',
      'date: 2026-11-28',
      'week: 2026-W48',
      'weekday: 星期六',
      'time: "10:18:43"',
      'category: 生活',
      '---',
      '',
      '<div class="mj-entry-meta">',
      '  <span class="mj-entry-date">2026/11/28</span>',
      '  <span class="mj-entry-time">10:18:43</span>',
      '  <span class="mj-entry-weekday">星期六</span>',
      '</div>',
      '',
      '原正文'
    ].join('\n'));
    const editStamp = new Date(2026, 11, 5, 16, 20, 30).getTime();
    diary.stat = { mtime: editStamp };
    f.setActiveFile(diary);
    diary.content += '\n新增一行';
    f.emitModify(diary);
    // 切换离开当前日记页，待同步防抖立即刷盘
    f.emitLeafChange({ path: 'ink notes/日记索引.md' });
    await new Promise(resolve => setTimeout(resolve, 250));

    assert.equal(diary.fm.date, '2026-12-05');
    assert.equal(diary.fm.week, '2026-W49');
    assert.equal(diary.fm.time, '16:20:30');
    assert.ok(diary.content.includes('<span class="mj-entry-time">16:20:30</span>'));
    assert.equal(f.getProcessCount(), 1, '自身写入触发了重复同步或死循环');
  } finally { f.cleanup(); }
});

test('仅修改分类、批量归类与撤销不改日记时间，随后编辑正文仍正常更新时间', async () => {
  const f = await fixture(['工作', '生活', '未分类'], { emitModify: true });
  try {
    const path = 'ink notes/日记/2026/11/2026-11-28-101843.md';
    const diary = f.put(path, [
      '---',
      'type: diary',
      'date: 2026-11-28',
      'week: 2026-W48',
      'weekday: 星期六',
      'time: "10:18:43"',
      'category: "生活"',
      '---',
      '',
      '<div class="mj-entry-meta">',
      '  <span class="mj-entry-date">2026/11/28</span>',
      '  <span class="mj-entry-time">10:18:43</span>',
      '  <span class="mj-entry-weekday">星期六</span>',
      '</div>',
      '',
      '原正文'
    ].join('\n'));
    diary.stat = { mtime: new Date(2026, 11, 5, 17, 0, 0).getTime() };

    await f.M.setCategory(diary, '工作');
    await new Promise(resolve => setTimeout(resolve, 250));
    assert.equal(diary.fm.category, '工作');
    assert.equal(diary.fm.date, '2026-11-28', '仅改分类误改了日期');
    assert.equal(diary.fm.time, '10:18:43', '仅改分类误改了时间');

    await f.M.undoLastCategoryChange();
    await new Promise(resolve => setTimeout(resolve, 250));
    assert.equal(diary.fm.category, '生活');
    assert.equal(diary.fm.date, '2026-11-28', '撤销归类误改了日期');
    assert.equal(diary.fm.time, '10:18:43', '撤销归类误改了时间');

    // 紧接着真正编辑正文，应正常按修改时间同步
    diary.stat = { mtime: new Date(2026, 11, 5, 17, 1, 2).getTime() };
    diary.content += '\n真正编辑了正文';
    f.emitModify(diary);
    await new Promise(resolve => setTimeout(resolve, 250));
    assert.equal(diary.fm.date, '2026-12-05', '改分类后真正编辑正文未能更新日期');
    assert.equal(diary.fm.time, '17:01:02', '改分类后真正编辑正文未能更新时间');
    assert.ok(diary.content.includes('<span class="mj-entry-time">17:01:02</span>'));
  } finally { f.cleanup(); }
});

test('cachedPreview 与 ensureHub 按 mtime 缓存避免重复读盘，分类改名同步更新视图状态', async () => {
  const f = await fixture(['工作', '工作/AI', '生活', '未分类']);
  try {
    const diary = f.put('ink notes/日记/2026/12/a.md', '---\ntype: diary\ncategory: 工作/AI\n---\n正文一段\n![[pic.png]]');
    diary.stat = { mtime: 1000 };
    const hub = f.files.get(ROOT + '工作.md');
    hub.stat = { mtime: 2000 };

    const readsBefore = f.getReadCount();
    await f.M.ensureHub('工作');
    await f.M.ensureHub('工作');
    assert.equal(f.getReadCount() - readsBefore, 1, 'ensureHub 未命中 mtime 缓存，重复读盘');

    // 验证 cachedPreview 在 mtime 不变时命中缓存、变化后刷新
    const p1 = await f.M.cachedPreview(diary);
    assert.equal(p1.summary, '正文一段');
    assert.equal(p1.imagePath, 'pic.png');
    diary.content = '---\ntype: diary\ncategory: 工作/AI\n---\n改了但mtime未变';
    const p2 = await f.M.cachedPreview(diary);
    assert.equal(p2.summary, '正文一段');
    diary.stat = { mtime: 1001 };
    const p3 = await f.M.cachedPreview(diary);
    assert.equal(p3.summary, '改了但mtime未变');

    // 验证分类改名同步更新已保存的标签页视图状态
    const store = f.M.getViewStore();
    store.index['leaf-1'] = { category: '工作/AI', ownOnly: false, shown: 40 };
    store.home['leaf-1'] = { category: '工作/AI', ownOnly: false, browse: '工作', expanded: ['工作', '工作/AI', '生活'] };
    const renamed = await f.M.renameCategory('工作', '项目', [{ file: { path: diary.path }, category: '工作/AI' }]);
    assert.equal(renamed.ok, true);
    assert.equal(store.index['leaf-1'].category, '项目/AI');
    assert.equal(store.home['leaf-1'].category, '项目/AI');
    assert.equal(store.home['leaf-1'].browse, '项目');
    assert.equal(store.home['leaf-1'].expanded.join(','), '项目,项目/AI,生活');
  } finally { f.cleanup(); }
});

test('移动端后台能力：loadPreviews 限制并发读盘，createDiary 在移动端复用当前标签页', async () => {
  const f = await fixture(['生活', '未分类']);
  try {
    let inFlight = 0;
    let peak = 0;
    const files = Array.from({ length: 12 }, (_, i) => {
      const file = f.put('ink notes/日记/2026/12/m-' + i + '.md', '---\ntype: diary\n---\n正文' + i);
      file.stat = { mtime: 100 + i };
      return file;
    });
    const origCachedRead = f.app.vault.cachedRead;
    f.app.vault.cachedRead = async file => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise(resolve => setTimeout(resolve, 5));
      const text = await origCachedRead(file);
      inFlight -= 1;
      return text;
    };

    const previews = await f.M.loadPreviews(files, 3);
    assert.equal(previews.length, 12);
    assert.equal(previews[0].summary, '正文0');
    assert.equal(previews[11].summary, '正文11');
    assert.ok(peak <= 3, '并发读盘超过上限：' + peak);

    const leafCalls = [];
    f.app.workspace.getLeaf = arg => {
      leafCalls.push(arg);
      return { openFile: async () => {} };
    };
    const fakeNow = {
      weekday: 7,
      toFormat: fmt => fmt === 'yyyy' ? '2026' : fmt === 'MM' ? '12' : fmt === 'yyyy-MM-dd' ? '2026-12-20' : fmt === 'HH:mm:ss' ? '12:00:00' : fmt === 'yyyy/MM/dd' ? '2026/12/20' : fmt === 'yyyy-MM-dd-HHmmss' ? '2026-12-20-120000' : '2026-W51'
    };
    f.dv.date = () => fakeNow;

    f.app.isMobile = false;
    await f.M.createDiary();
    f.app.isMobile = true;
    await f.M.createDiary();
    assert.deepEqual(leafCalls, ['tab', false], '移动端应复用当前叶而非持续新开 tab');
  } finally { f.cleanup(); }
});

test('预览读盘失败不缓存空值；同版本并发请求只读取一次', async () => {
  const f = await fixture(['未分类']);
  try {
    let reads = 0;
    const file = f.put('ink notes/日记/重试.md', '重试成功');
    f.app.vault.cachedRead = async () => {
      if (++reads === 1) throw new Error('temporary');
      return '重试成功';
    };
    assert.equal((await f.M.cachedPreview(file)).summary, '');
    const results = await Promise.all([f.M.cachedPreview(file), f.M.cachedPreview(file)]);
    assert.equal(results[0].summary, '重试成功');
    assert.equal(results[1].summary, '重试成功');
    assert.equal(reads, 2);
  } finally { f.cleanup(); }
});

test('删除日记：缺少回收站时安全退出，绝不回退到永久删除', async () => {
  const f = await fixture(['未分类']);
  try {
    const file = f.put('ink notes/日记/保留.md', '保留');
    let permanent = 0, trashed = 0;
    f.app.fileManager.trashFile = undefined;
    f.app.vault.trash = undefined;
    f.app.vault.delete = async () => { permanent++; };
    assert.equal(await f.M.deleteDiary({ file }), false);
    assert.equal(permanent, 0);
    f.app.vault.trash = async item => { assert.equal(item.path, file.path); trashed++; };
    f.win.confirm = () => false;
    assert.equal(await f.M.deleteDiary({ file }), false);
    f.win.confirm = () => true;
    assert.equal(await f.M.deleteDiary({ file }), true);
    assert.equal(trashed, 1);
  } finally { f.cleanup(); }
});

async function draftFixture() {
  const f = await fixture(['未分类']);
  const {vault, workspace} = f.app;
  f.dv.date = () => ({weekday: 7, toFormat: key => ({
    yyyy:'2026', MM:'12', 'yyyy-MM-dd':'2026-12-20', 'HH:mm:ss':'16:09:35',
    'yyyy/MM/dd':'2026/12/20', 'yyyy-MM-dd-HHmmss':'2026-12-20-160935'
  })[key] || '2026-W51'});
  workspace.getLeaf = () => ({openFile: async file => f.emitLeafChange(file)});
  workspace.getLeavesOfType = () => [];
  vault.getConfig = () => 'local';
  vault.trash = async (file, system) => {
    assert.equal(system, false);
    await f.app.fileManager.trashFile(file);
  };
  f.win.setTimeout = (fn, delay) => setTimeout(fn, Math.min(15, delay));
  return f;
}

test('新建日记：只有离开后仍完全未改的本次新建文件进入回收站', async () => {
  const f = await draftFixture();
  try {
    const file = await f.M.createDiary();
    const old = f.put('ink notes/日记/已有.md', file.content);
    assert.equal(f.trashed.length, 0);
    f.emitLeafChange(old);
    await new Promise(r => setTimeout(r, 50));
    f.emitLeafChange(null);
    await new Promise(r => setTimeout(r, 50));
    assert.deepEqual(f.trashed, [file.path]);
    assert.equal(f.files.get(old.path), old);
  } finally { f.cleanup(); }
});

test('新建日记：正文、图片、分类、撤回编辑、改名、未保存编辑和路径替换都要保留', async () => {
  for (const scenario of ['text','photo','category','editor','rename','dirty','replace','return','disabled','unload','readRace']) {
    const f = await draftFixture();
    try {
      const file = await f.M.createDiary();
      if (scenario === 'text') file.content += '正文';
      if (scenario === 'photo') file.content += '![[照片.png]]';
      if (scenario === 'category') file.content = file.content.replace('未分类','生活');
      if (scenario === 'editor') f.emitWorkspace('editor-change', {}, {file});
      if (scenario === 'rename') f.emitVault('rename', file, file.path);
      if (scenario === 'dirty') f.app.workspace.getLeavesOfType = () => [{view:{file,editor:{getValue:()=>file.content+'尚未保存'}}}];
      if (scenario === 'replace') f.put(file.path, file.content);
      if (scenario === 'disabled') f.app.vault.getConfig = () => 'none';
      if (scenario === 'readRace') f.app.vault.read = async () => { f.emitWorkspace('editor-change', {}, {file}); return file.content; };
      f.emitLeafChange(f.config);
      if (scenario === 'return') f.emitLeafChange(file);
      if (scenario === 'unload') f.cleanup();
      await new Promise(r => setTimeout(r, 35));
      assert.equal(f.trashed.length, 0, scenario);
    } finally { f.cleanup(); }
  }
});

test('模板日记：必须先看到空文件创建事件，再核对模板写入，已有文件不能登记', async () => {
  const f = await draftFixture();
  try {
    const raw = f.M.diaryText(f.dv.date()) + '\n';
    const head = raw.split('```dataviewjs')[0];
    for (const fresh of [false, true]) {
      const file = f.put('ink notes/日记/' + (fresh ? '新建' : '已有') + '.md', '');
      file.stat = {size:0, mtime:1};
      if (fresh) f.emitVault('create', file);
      f.emitLeafChange(file);
      f.M.expectDiaryTemplate(file, head);
      file.content = raw;
      f.emitModify(file);
      await new Promise(r => setTimeout(r, 3));
      f.setActiveFile(null);
      f.emitWorkspace('file-open', null);
      await new Promise(r => setTimeout(r, 45));
    }
    assert.deepEqual(f.trashed, ['ink notes/日记/新建.md']);
  } finally { f.cleanup(); }
});
