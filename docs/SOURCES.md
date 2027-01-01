# 内容来源与依据清单（Sources & Provenance）

> 适用范围：英文闪卡园的单词、音标、中文释义、教材单元、场景对话、歌曲歌词、故事文本、图标与学习参数。
> 原则：**任何知识点都必须能追溯到本仓库的具体文件、脚本或外部公开来源**；无法追溯的说法不写进文档，标注为「本项目整理 / 改写」并说明局限。

---

## 1. 总览

| 知识点类别 | 数量 | 来源性质 | 主要依据（可核验） |
|---|---:|---|---|
| 教材核心词（含年级/学期/单元） | 1069 | 第三方公开词表 | `data/textbook-index.json`（每册 `source` 字段指向英语朗读宝页面）；`scripts/build_textbook_index.mjs` |
| 拓展词 | 503 | 本项目早期自建词库 | 历史快照 `data/words.base.js`；`scripts/build_words.mjs` 从旧 `assets/words.js` 去重保留 |
| 英式音标 | 1572（0 缺失） | 页面音标 + 人工整理 | `data/textbook-index.json`、`data/word-overrides.json`、`data/ipa-supplement.json`；优先级见 `scripts/build_words.mjs:269-272` |
| 中文释义 / 词性 | 1572 | 页面释义 + 人工修正 | `data/textbook-index.json`、`data/word-overrides.json`（`gloss` / `pos`） |
| 图标 | 1572 | emoji + 手绘 SVG + 色块 | `data/word-icons.json`、`scripts/make_icons*.py`、`assets/icons/*.svg` |
| 场景对话与句中音标 | 41 个场景 / 301 个 `notes` 键 | **本项目原创编写** | `assets/scenes.js`；`scripts/verify_words.cjs` 校验键必须在所在句中 |
| 传统童谣歌词与句中音标 | 9 首 / 73 个 `notes` 键 | 传统童谣公开版本整理 | `assets/songs.js`；公版参考见 §5 |
| 版权曲目音频 | 15 首 | 原版权方 | `assets/songs.js`（`lines: []`）、`music/*.mp3`；不摘录歌词，见 §5 |
| 双语故事与生词音标 | 33 篇 / 133 个 `STORY_GLOSSARY` 键 | 公版文学 / 传统故事的**简化改写** | `assets/stories.js`（每篇 `desc` 标出处）；公版参考见 §6 |
| 学习算法参数 | — | 通用方法 + 本项目实现 | Leitner 间隔重复；参数见 `assets/app.js`（`SRS_INTERVALS`、`pickWeightedQueue` 等） |

---

## 2. 教材词表（核心词 1069）

- **对齐版本**：沪教牛津版小学英语 1–6 年级，上下册共 12 册。档案定义在 `skills/english-textbook-flashcards/profiles/hjbsz.json`（`id: "hjbsz"`，别名 `沪教牛津 / 牛津上海版 / 沪教版 / 牛津小学英语`）。
- **实际抓取来源**：英语朗读宝公开页面 `https://yyld.51jiaoxi.com`，每册的真实 URL 已逐条写在 `data/textbook-index.json` 的 `source` 字段，例如一年级上册为 `https://yyld.51jiaoxi.com/yishang/hjbsz_danci.html`。抓取与解析逻辑见 `scripts/build_textbook_index.mjs` 与 `skills/english-textbook-flashcards/scripts/fetch_words.mjs`。
- **人工修正**：部分单元标题因公开页面缺失或粘连，在 `scripts/build_words.mjs` 的 `UNIT_TITLE_FIX` 与 `data/word-overrides.json`（`skip` / `rename` / `gloss` / `ipa` / `icon` / `hiddenCategories`）中集中修正。`hiddenCategories` 当前含 `military`，因此当前 `assets/words.js` 不输出军事分类。
- **局限与复核**：这是**第三方公开词表**，不是上海教育出版社官方授权数字教材，不代表全部版本/年份完全一致；单元标题与释义经人工校对，正式用于课堂教学前请以学校实际用书复核。`scripts/build_textbook_index.mjs` 文件头也写明「正式使用前请以学校实际用书复核」。

## 3. 拓展词（503）

- 来自项目早期自建的主题词库，历史快照保留在 `data/words.base.js`（生成器不读取它，仅作参考）；`scripts/build_words.mjs` 将未被教材收录的词保留为 `level: 'extension'`，并沿用原有主题分类、图标与释义。
- **局限**：拓展词不绑定任何教材版本，属于「教材之外的常用词」，由本项目维护者整理；不是教材必背词表。

## 4. 音标、释义与图标

### 4.1 音标优先级（以代码为准）

`scripts/build_words.mjs:269-272` 的实际兜底顺序：

1. `data/word-overrides.json` 的 `ipa` 字段（126 条人工修正）
2. 上一次 `assets/words.js` 中已有的音标
3. `data/textbook-index.json` 的页面音标（751 条、去重后 676 个词，来自英语朗读宝）
4. `data/ipa-supplement.json`（317 条人工补充）

合并后由 `normalizeIpa()`（`scripts/build_words.mjs:177-207`）统一为英式 IPA 写法（如 `/'/`→`/ˈ/`、`/oʊ/`→`/əʊ/`）。当前 1572 词音标 0 缺失，可由 `node scripts/verify_words.cjs` 核验。

> **说明**：补充音标与人工修正均为本项目整理，**未绑定特定外部词典版本，也没有自动化词典或 eSpeak 生成流水线**。如需权威校音，请以学校教材与 Oxford / Cambridge 等英式词典复核。

### 4.2 中文释义与词性

- 教材词释义来自 `data/textbook-index.json` 页面（含词性前缀如 `n.` / `adj.`），经 `data/word-overrides.json` 的 `gloss` / `pos` 人工修正；拓展词沿用历史词库释义。
- `scripts/verify_words.cjs` 校验「中文释义唯一」（如 `gift` = 赠品、`present` = 礼物），避免同义歧义。

### 4.3 图标

- emoji 写在 `data/word-icons.json` 或词条 `icon` 字段；
- emoji 画不对或没有的实物（火龙果、柚子、冰箱、洗衣机、衣柜、抽屉、水壶等）使用 `assets/icons/*.svg`，由 `scripts/make_icons.py`、`scripts/make_icons_extra.py`、`scripts/make_icons_fix.py` 生成的手绘 SVG；
- 颜色类用 `swatch` 真实色片。

## 5. 场景对话与歌曲

### 5.1 场景对话（41 个）

- `assets/scenes.js` 中全部 41 个场景与对话文本均为**本项目原创编写**，对应生活与拓展话题，非教材课文原文，也未引用外部剧本。
- `lines[].notes` 共 301 个句中音标键，由本项目人工标注；`scripts/verify_words.cjs` 强制校验每个 `notes` 键都能用 `\b...\b` 在对应英文句中匹配到，避免标注静默失效。

### 5.2 9 首带歌词童谣（传统童谣）

`assets/songs.js` 中 `lines` 非空的 9 首：Twinkle Twinkle Little Star、Row Row Row Your Boat、Mary Had a Little Lamb、London Bridge Is Falling Down、The Wheels on the Bus、Old Macdonald Had a Farm、Baa Baa Black Sheep、Humpty Dumpty、Jack and Jill。

- 歌词为传统童谣常见公开版本整理，中文译为本项目自编；句中音标 73 个键为人工标注，同样受 `verify_words.cjs` 校验。
- 公版参考（按美国版权法，2026 年时 1930 年及以前出版的作品进入公有领域）：
  - Public Domain Information Project 儿童歌曲清单：<https://www.pdinfo.com/pd-music-genres/pd-children-songs.php>
  - Peabody Kids 公版童谣词库：<https://peabody.kids/music/sing/words>
- **特别说明《The Wheels on the Bus》**：传统旋律年代久远，但现代歌词版本（常见 1939 年版）的版权状态在部分资料中被明确标注为「无法确认」：<https://www.pdinfo.com/pd-music-genres/pd-children-songs.php>、<https://teach.peabody.kids/preschool/guides/songs-you-can-print>。本项目收录的是传统常见于童谣集的版本；若用于公开商业发行，请先向版权方核实。**音频文件的版权另计**，不等于歌词公版。

### 5.3 15 首版权曲目（仅音频）

`assets/songs.js` 中 `lines: []` 的 15 首，`music/*.mp3` 提供音频，播放器显示「纯享版 · 版权曲目，只提供音频，歌词请看官方 MV」，**不摘录或展示歌词**；权利归各曲目原版权方。曲目清单（以 `assets/songs.js` 为准）：

- 动画金曲 7 首：Nobody Like U、Peaches、Surface Pressure、We Don't Talk About Bruno、Sunflower、Enemy、Dance the Night Away
- 流行/影视金曲 8 首：500 Miles、Big Big World、Count On Me、Proud of You、Seasons in the Sun、Yesterday Once More、You Are My Sunshine、Let It Be Me

> ⚠️ 这 15 首音频随仓库提交，公开托管存在版权投诉风险；若要长期公开部署，建议替换为已授权音源或移出版本库。

## 6. 双语故事（33 篇）

- 出处逐篇写在 `assets/stories.js` 的 `desc` 字段：
  - **安徒生 5 篇**：丑小鸭、拇指姑娘、皇帝的新装、卖火柴的小女孩、海的女儿（Hans Christian Andersen, 1805–1875）
  - **伊索寓言 10 篇**：龟兔赛跑、狮子与老鼠、狐狸与葡萄、狼来了、蚂蚁与蚱蜢、乌鸦喝水、狐狸和乌鸦、城市老鼠和乡下老鼠、金鹅、风和太阳
  - **格林童话 9 篇**：小红帽、糖果屋、白雪公主、长发公主、灰姑娘、侏儒怪、青蛙王子、不来梅的音乐家、小精灵和鞋匠（Jacob Grimm, 1785–1863；Wilhelm Grimm, 1786–1859）
  - **中国故事与寓言 9 篇**：司马光砸缸、孔融让梨、曹冲称象、守株待兔、拔苗助长、亡羊补牢、花木兰、年的传说、嫦娥奔月（其中 3 篇 `desc` 标「中国寓言」）
- **文本性质**：以上均为**本项目用简单英语重新改写的简写版**，每篇 10~11 句，不是原作逐字译文；中文译文亦为本项目自编。公版参考：
  - 美国国会图书馆《Folk-lore and fable: Æsop, Grimm, Andersen》：<https://www.loc.gov/item/09028196/>
  - Project Gutenberg《Grimms' Fairy Tales》：<https://www.gutenberg.org/ebooks/2591>
  - Project Gutenberg Canada《H. C. Andersen (1805–1875)》：<https://gutenberg.ca/authors-preview-ca/h-c-andersen/>
- **难度表述**：原文曾写「A1~A2 级短句」，属于项目自定的低龄难度定位，**非官方 CEFR 分级认证**；可核验的客观事实是「每篇 10~11 句、短句改写」（由 `assets/stories.js` 的 `sentences` 数组统计）。
- 生词音标 `window.STORY_GLOSSARY` 共 133 个键，由本项目人工整理，键必须与正文拼写完全一致（含 `-s` / `-es` 变形）。

## 7. 学习方法与语音参数

- **间隔重复**：采用 Leitner 盒子法（Sebastian Leitner 提出），本项目实现为 5 盒、认识后间隔 1 / 2 / 4 / 7 / 15 天，参数见 `assets/app.js` 的 `SRS_INTERVALS`；错词连续答对 2 次移出、游戏权重「错词 50% / 到期 30% / 其余 20%」等见 `pickWeightedQueue()` / `rateWord()`。这些都是**本项目自选参数**，不是教材或权威标准规定。
- **发音**：调用浏览器内置 Web Speech API（`speechSynthesis`），优先英式 `en-GB`，音色与兜底策略见 `assets/app.js` 与 `README.md`「浏览器兼容」。浏览器音色由操作系统/浏览器提供，本项目不内置音频合成模型。

---

## 7.1 卡片语境例句与同现词

| 项 | 依据 |
|---|---|
| 例句语料 | 共 751 句，全部来自 `assets/scenes.js`（41 场景对话）、`assets/stories.js`（33 篇故事正文）、`assets/songs.js`（9 首带完整歌词的童谣），即上文第 4–6 节来源，不新增外部例句 |
| 等价表达 | `assets/app.js` 的 `CONTEXT_ALIASES`：`school bag` ↔ `bag for school / schoolbag`、`pencil case` ↔ `pencil-case / pencil box`、`go to school` ↔ `goes to school / going to school`、`after school` ↔ `after class`；均为项目语料与词表中真实出现的写法，界面会标出「句中写作」 |
| 选句规则 | 义项匹配优先 → 场景优先 → 短句优先；剔除 `It's "...".` 一类拼读元语言句；无合适例句的词留空不编造 |
| 一起出现过的词 | 同一出处内按与例句距离加权（同句 3 / 相邻 2 / 其余 1），只取 `assets/words.js` 中有词性标注的实词，同类词性优先，最多 4 个 |

## 8. 核验方式（全部可本地复现）

```bash
# 词库结构、音标 0 缺失、重复词/释义、notes 音标键、故事 id 与句数
node scripts/verify_words.cjs

# skill 流水线 38 项单测
node --test skills/english-textbook-flashcards/tests/*.test.mjs

# 核对教材词表来源 URL（每册的 source 字段）
node -e "const d=require('./data/textbook-index.json');console.log(d.map(b=>b.grade+'上/下 '+b.source).join('\n'))"
```

## 9. 已清理的无依据或失实表述

| 原表述 | 问题 | 现处理 |
|---|---|---|
| 「音标来自词典 + eSpeak 生成后人工校正」 | 仓库中无词典名称、eSpeak 脚本或生成记录，无法追溯 | 改为按 `scripts/build_words.mjs` 实际四级来源与人工整理说明 |
| 「28 个场景对话」 | 与 `assets/scenes.js` 的 41 个不一致 | 改为 41 个，清单对齐数据源 |
| 「全部用 A1~A2 短句改写」 | 未做 CEFR 分级认证，属主观断言 | 改为「每篇 10~11 句、简单英语改写」，并注明非官方分级 |
| 「9 首公版童谣」一概而论 | 《The Wheels on the Bus》歌词版本版权有争议 | 单列争议说明与核验链接，音频版权另计 |
| 「护膝等配手绘 SVG」 | 词库中无「护膝」词条 | 换成词库中确实存在的示例 |
| 「hidden（隐藏分类，如 military）」 | 当前 `assets/words.js` 无 hidden 分类，`military` 是在生成期由 `hiddenCategories` 排除 | 按生成期配置说明 |
| 「统一 en-GB 朗读」绝对化 | 在线英文音色不可用时代码会兜底到系统默认音色（可能非英语） | 补充说明见「浏览器兼容」 |
