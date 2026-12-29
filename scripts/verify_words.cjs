const fs = require('fs');
const vm = require('vm');
const sb = { window: {} };
vm.createContext(sb);
for (const f of ['assets/words.js', 'assets/scenes.js', 'assets/songs.js', 'assets/stories.js']) {
  vm.runInContext(fs.readFileSync(f, 'utf8'), sb);
}
const cats = sb.window.WORD_CATEGORIES;
const all = cats.flatMap((c) => c.words);
const visible = cats.filter((c) => !c.hidden);
console.log('visible categories', visible.length, 'all', cats.length);
console.log('words', all.length, 'visible', visible.flatMap((c) => c.words).length);
const byLevel = all.reduce((a, w) => { a[w.level] = (a[w.level] || 0) + 1; return a; }, {});
console.log('level', byLevel);
const byGrade = all.reduce((a, w) => { const k = w.grade == null ? 'ext' : w.grade; a[k] = (a[k] || 0) + 1; return a; }, {});
console.log('grade', byGrade);
const en = new Map();
for (const c of cats) for (const w of c.words) en.set(w.en.toLowerCase(), (en.get(w.en.toLowerCase()) || 0) + 1);
const dupEn = [...en].filter(([, n]) => n > 1).map(([k]) => k);
console.log('dup en', dupEn);
const zh = new Map();
for (const w of all) { const k = w.zh.trim(); zh.set(k, (zh.get(k) || 0) + 1); }
const dupZh = [...zh].filter(([, n]) => n > 1).map(([k]) => k);
console.log('dup zh', dupZh);
console.log('scenes', sb.window.DIALOGUE_SCENES.length, 'songs', sb.window.SONG_LIBRARY.length, 'stories', sb.window.STORY_LIBRARY.length);
const sids = sb.window.STORY_LIBRARY.map((s) => s.id);
const dupStoryIds = sids.filter((id, i) => sids.indexOf(id) !== i);
console.log('dup story ids', dupStoryIds);
console.log('story sentence counts', sb.window.STORY_LIBRARY.map((s) => s.id + ':' + s.sentences.length).join(' '));
console.log('glossary keys', Object.keys(sb.window.STORY_GLOSSARY).length);
const bad = cats.flatMap((c) => c.words.filter((w) => !w.en || !w.zh || !w.ipa));
console.log('missing fields', bad.length);
const noGradeCore = all.filter((w) => w.level === 'core' && (w.grade == null || typeof w.grade !== 'number'));
console.log('core missing grade', noGradeCore.length);
const emptyCats = visible.filter((c) => !c.words.length).map((c) => c.id);
console.log('empty visible cats', emptyCats);

// 场景 / 歌曲的行内音标键（notes）必须能在对应英文句里匹配到，否则高亮标注静默失效
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const badNotes = [];
for (const group of [
  { label: 'scene', list: sb.window.DIALOGUE_SCENES },
  { label: 'song', list: sb.window.SONG_LIBRARY },
]) {
  for (const item of group.list) {
    for (const line of item.lines || []) {
      for (const key of Object.keys(line.notes || {})) {
        const re = new RegExp('\\b(' + escapeRe(key) + ')\\b', 'i');
        if (!re.test(line.en || '')) {
          badNotes.push(group.label + ':' + item.id + '「' + (line.en || '') + '」中的 notes 键 ' + key);
        }
      }
    }
  }
}
console.log('bad notes keys', badNotes.length, badNotes.slice(0, 5));

// 有任何硬错误就返回非 0，供 CI 与本地脚本拦截
const problems = [];
if (!cats.length) problems.push('词库为空');
if (bad.length) problems.push(bad.length + ' 个词缺 en / zh / ipa');
if (noGradeCore.length) problems.push(noGradeCore.length + ' 个核心词缺 grade');
if (dupEn.length) problems.push('重复的英文词: ' + dupEn.join(', '));
if (dupZh.length) problems.push('重复的中文释义: ' + dupZh.join(', '));
if (dupStoryIds.length) problems.push('重复的故事 id: ' + dupStoryIds.join(', '));
if (emptyCats.length) problems.push('空分类: ' + emptyCats.join(', '));
if (badNotes.length) problems.push(badNotes.length + ' 个 notes 音标键不在所在句中: ' + badNotes.slice(0, 3).join('；'));
if (problems.length) {
  console.error('✖ 词库校验失败：' + problems.join('；'));
  process.exit(1);
}
console.log('✔ 词库校验通过');