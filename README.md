# 英文闪卡园 · Flashcard Garden · 纯静态版

按教材年级组织的常见英文单词闪卡，词表对齐**沪教牛津版小学 1–6 年级教材单元**：实物图 + 英文 + 中文释义，点击卡片即可听发音；音标默认隐藏，生词高亮，点开卡片才显示音标。另附 41 个场景对话、24 首英文歌曲、33 篇中外故事与互动小游戏。中文默认显示，右上角 `CN` 开关一键切换。

> **内容来源与依据**：词表、音标、释义、对话、歌词、故事的出处与核验方式见 [docs/SOURCES.md](./docs/SOURCES.md)；任何无法追溯的说法不写入文档。

**纯 HTML / CSS / JavaScript，无框架、无构建、无后端、无外部依赖**。双击 `index.html` 就能用，也可以直接托管到 GitHub Pages。

## 功能

- **1572 个单词，只按年级分类**：1069 个教材核心词（标年级、学期、单元，来自第三方公开词表，见 [docs/SOURCES.md](./docs/SOURCES.md)）+ 503 个本项目整理的拓展词；顶部只有「全部 / 一~六年级 / 拓展」一排筛选，不再显示主题分组或分类标签。教材词按 12 册组织（一年级上册 … 六年级下册），拓展词沿用 31 个主题分类（水果、颜色、食物、动物、文具、家具、厨具、侏罗纪、海洋生物、植物、二十四节气、四季、天气、穿着、身体部位、健康看病、购物付款、交通出行、职业工作、房间家居、工具维修、时间概念、爱好休闲、数字计量、运动综合、节日庆典、家庭、心情、校园、日常、中国节日）。`data/word-overrides.json` 的 `hiddenCategories` 含 `military`，生成时不输出军事分类
- **教材单元对齐**：按「全部 / 一~六年级 / 拓展」筛选；卡片底部标注 `三年级上 · U5` 之类的教材位置，核心词与拓展词分层
- **英式发音与拼写**：优先 `en-GB` 朗读（在线英文音色不可用时自动兜底到系统默认音色，见「浏览器兼容」），拼写采用英式（grey、pyjamas、trainers、biscuit、chips、underground、fridge、rubber、school bag 等）
- **生词与音标**：没点开过的词右上角有小圆点；音标默认隐藏，点击卡片显示音标并朗读，已读状态记在 `learn:done:english`（`localStorage`）
- **真实语境例句**：点开卡片除音标与朗读外，还会弹出语境浮层——从项目已有的 751 句真实语料（41 场景对话 + 33 篇故事 + 9 首带歌词童谣）中选取含该词的例句，附中文、出处、「朗读例句」「换一句」以及「一起出现过的词」（可点击跳转）。选句优先义项匹配的场景短句，过滤拼读元语言句（`It's "apple".` 之类），并识别等价表达（`school bag` ↔ `bag for school`）；确实没有合适例句的词留空不编造。例句与同现词均按需计算、不增加首屏开销，依据见 [docs/SOURCES.md](./docs/SOURCES.md)
- **间隔重复与今日复习**：点开卡片后可标「✓ 认识 / ✗ 不认识」，按 Leitner 1 / 2 / 4 / 7 / 15 天自动安排下次复习；单词页顶部「🔁 今日复习」只显示到期词，复习与游戏答题共用同一份掌握度
- **错词本**：标「不认识」或答错的词自动进入错词本；游戏按「错词 50% + 到期复习 30% + 其余 20%」加权出题，也可在分类下拉选「📕 错词本」集中练；错词连续答对 2 次自动移出。数据存 `learn:srs:english` / `learn:wrong:english`（`localStorage`，与数学站、语文站统一键名；旧 `flashcard:*` 键首次打开自动迁移）
- **学习进度面板**：单词页顶部一屏看完——当前年级范围的「已掌握 / 学习中 / 未学」堆叠进度条，今日目标（5 / 10 / 20 / 30 词可点选，默认 10）与完成条，🔥 连续打卡天数与历史最长，最近 7 天学习柱状图（悬停看当天词数）；掌握 5 / 20 / 50 / 120 词依次解锁 🌱 小种子 → 🌿 发芽 → 🪴 长叶 → 🌳 成树 → 🌸 开花，并提示「再掌握 N 词到下一阶段」。默认**紧凑版**（约 130px 高，只留核心指标，隐藏柱状图、目标按钮与小结），点「展开 / 紧凑」切换并记在 `flashcard:compact`；「去练错词」一键跳到游戏并开一局错词本，错词不足 4 个时显示原因提示而非静默无反应。每日记录存 `learn:daily:english`（`YYYY-MM-DD` → 当天学过的词，只留近 60 天），目标存 `learn:goal:english`；连续打卡 `learn:streak` 三站共用
- **学习周报卡片（简洁版）**：进度面板标题行右侧「分享」按钮，用 `<canvas>` 本地绘制 750×1420 竖版 PNG：本周掌握词数、连续打卡 / 本周学习 / 今日目标、最近 7 天柱状图、🌱→🌸 五阶成长与本周小结；右下角带项目二维码（`assets/qr-project.png`，指向本站 Pages 地址），扫码即可打开闪卡园。弹窗内仅提供「保存」「分享」两个简洁文字按钮；**不含错词、不写姓名/学校/定位、不上传任何数据**，统计全部来自 `learn:srs:english / learn:daily:english` 与现有进度面板口径
- **中文释义唯一**：同一中文释义不会对应多个英文单词（如 `gift` = 赠品、`present` = 礼物），避免歧义
- **41 个场景对话**：洗漱、早上、中午、晚上、吃饭、上厕所、上课、运动、徒步、睡觉、问时间、问路、认一认、问问题、心情、侏罗纪、海洋生物、动物园、历史、军事、在商店、在餐厅、看医生、坐公交、过生日、周末计划、修理东西、寄快递、收拾书包、我会上台啦、最喜欢的季节、摸一摸闻一闻、在农场、什么声音、儿童节、种向日葵、爷爷奶奶的一天、保护地球、未来想做什么、美术课、安全第一；对话为本项目原创编写，完整清单见 `assets/scenes.js`
- **角色扮演**：场景对话页点「角色扮演」可切换「我演」的角色，隐藏自己台词的英文，只保留中文提示；「播放对方台词」后「开始录音」接话、回放并自评，不额外占用单词 SRS 盒；录音同样只存内存 Blob
- **分角色朗读**：场景对话按 `who` 分配角色音色——小孩优先童声、女性优先女声、男性优先男声，同一场里每个角色尽量拿到不同音色（同班同学、两位成年人也不会撞音）；系统童声不足时用最清楚的空闲音色 + 轻微音高（1.1~1.14）塑成童声，整体音高上限 1.32，避免变调过猛带来失真、听不清。每句还带情绪：场景氛围 + 标点 + 情绪词共同决定快慢高低，感叹句更跳、疑问句上扬、迟疑句放慢。故事自动拆分旁白与引号对白，旁白沉稳、对白带感叹 / 疑问语气
- **24 首英文歌曲**：传统童谣 9 首（小星星、划小船、玛丽的小羊羔、伦敦桥、公交车上的轮子、老麦克唐纳有个农场、咩咩黑羊、蛋头先生、杰克和吉尔）、动画金曲 7 首（Nobody Like U、Peaches、Surface Pressure、We Don't Talk About Bruno、Sunflower、Enemy、Dance the Night Away）、流行/影视金曲 8 首（500 Miles、Big Big World、Count On Me、Proud of You、Seasons in the Sun、Yesterday Once More、You Are My Sunshine、Let It Be Me）；音频统一放在根目录 `music/`。9 首传统童谣配**完整歌词**并可逐句跟读（公版依据与《The Wheels on the Bus》歌词版本争议见 [docs/SOURCES.md](./docs/SOURCES.md)），其余 15 首为版权曲目，只提供音频（纯享版），不摘录歌词。一首播完即停，不会自动切到下一首
- **33 篇双语故事**：安徒生 5 篇（丑小鸭、拇指姑娘、皇帝的新装、卖火柴的小女孩、海的女儿）、伊索寓言 10 篇、格林童话 9 篇，以及中国故事与寓言 9 篇（司马光砸缸、孔融让梨、曹冲称象、守株待兔、拔苗助长、亡羊补牢、花木兰、年的传说、嫦娥奔月）；出处逐篇写在 `assets/stories.js` 的 `desc` 字段，正文为**本项目用简短英语改写的简写版**（每篇 10~11 句，非原作逐字译文，可核验事实见 [docs/SOURCES.md](./docs/SOURCES.md)），逐句中英对照。朗读时先读标题，再用旁白语气逐句读正文，引号里的对白会自动换角色音色；一篇读完即停，不会自动接下一篇；生词会在词后标注音标
- **全局中文开关**：右上角 `CN` 开关，**高亮（橙色）= 显示中文，置灰 = 隐藏中文**，一键隐藏卡片释义、对话译文、歌词译文与标题，英文与音标始终保留，状态记忆在 `localStorage`
- **图物一致**：能对上实物的一律用 emoji；emoji 里没有的实物（火龙果、柚子、冰箱、洗衣机、衣柜、抽屉、水壶等）配 `assets/icons/` 下的手绘 SVG，画的就是那个东西；颜色类直接用真实色块，杜绝「火龙果配一条龙」这类错配
- **互动小游戏**：五种题型，20 题一轮，记录正确率与最长连对，答题结果同步进间隔重复与错词本
  - 英文 → 中文、中文 → 英文：四选一，干扰项优先取同分类词
  - 🔊 听音选词：只放发音不放文字，从四个长度接近的英文单词里选；有「再听一次」可重听（浏览器不能朗读时自动降级为看中文选英文）
  - ⌨️ 拼写单词：看中文拼出英文（回车或点提交），提示「共 N 个字母」+「💡 提示首字母」；比对不分大小写、忽略多余空格；只抽 12 个字母以内的短词（约 1417 个），拼对后自动朗读一遍
  - 看中文说英文：看中文与实物图，先「听标准发音」，再「开始录音」（最多 8 秒）→「回放录音」→「我读对了 / 再练一次」自评；录音通过浏览器 `MediaRecorder` 仅存内存 Blob，不落盘、不上传，自评结果写回 `flashcard:srs` 与错词本；麦克风不可用（如 `file://` 或未授权）时自动降级为「听标准音 + 自评」
- **句中音标**：对话、歌词与故事正文里多音节、不易读的单词会以小号灰字标注音标；对话与歌词只标首次出现，故事会标出每一次出现；这些音标由本项目人工标注，`scripts/verify_words.cjs` 会校验对话/歌词的 `notes` 键必须出现在所在句中（依据见 [docs/SOURCES.md](./docs/SOURCES.md)）
- **点击发音**：调用浏览器内置 Web Speech API 朗读单词或整句对话；浏览器不支持或缺少英文语音包时弹出提示，建议改用 Chrome / Safari / Edge
- **连续播放**：场景对话「播放全部」、歌曲「朗读歌词」在同一篇内逐句跟读，可随时停止；读完当前篇 / 当前首即停，不自动续播下一篇 / 下一首
- **深色模式**：跟随系统偏好，手动切换后记忆在 `localStorage`
- **搜索**：顶栏搜索框按当前页签实时过滤——单词支持英文 / 中文 / 音标，情景 / 歌曲 / 故事支持标题与内容；按 `/` 快速聚焦、`Esc` 或点 × 清空；游戏页签自动隐藏
- **年级记忆**：上次选择的年级保存在 `localStorage`，下次打开保持同一视图
- **键盘友好**：卡片与对话句子支持 Tab 聚焦与回车触发
- **响应式布局**：桌面五列、平板三到四列、手机两列网格；年级与曲目导航横向滚动，不挤压内容；尊重 `prefers-reduced-motion`

## 目录结构

```
index.html              # 页面骨架（可直接双击打开）
server.cjs              # 零依赖静态服务器（部署 / 本地预览）
favicon.svg             # 站点图标（叠放闪卡 + Aa，同时用于顶栏 logo）
assets/qr-project.png   # 周报卡片右下二维码（指向本站 Pages 地址）
assets/style.css        # 全部样式（设计基调见 DESIGN.md）
assets/words.js         # 单词数据源（由 scripts/build_words.mjs 生成，勿手改）
assets/icons/*.svg      # 手绘实物图标（emoji 画不对或没有的词）
assets/scenes.js        # 场景对话数据源
assets/songs.js         # 歌曲数据源（24 首，歌词 + 音频路径）
assets/stories.js       # 故事会数据源（33 篇：安徒生 5 + 伊索 10 + 格林 9 + 中国故事 9）
data/words.base.js      # 历史底稿（仅作参考快照，生成器不再读取）
data/textbook-index.json# 沪教牛津版 1–6 年级单元词表索引（含页面音标）
data/word-overrides.json# 跳过词、英文名、人工音标与释义修正
data/ipa-supplement.json# 缺失音标的英式补充
data/word-icons.json    # 人工 emoji 图标映射
scripts/build_words.mjs # 生成 assets/words.js，并校验音标 / 图标 / 释义
scripts/build_textbook_index.mjs # 抓取公开词表生成 data/textbook-index.json
music/*.mp3             # 24 首歌曲音频（文件名即曲目名）
assets/app.js           # 页签 / 年级筛选 / 发音 / 播放 / 中文开关 / 游戏 / 主题
.nojekyll               # 告诉 GitHub Pages 跳过 Jekyll 处理
```

## 本地预览

```bash
# 方式一：直接双击 index.html

# 方式二：用内置零依赖静态服务器
node server.cjs
# 打开 http://localhost:5000

# 方式三：任意静态服务器
python -m http.server 8080
```

## 发布到 GitHub Pages

1. 把仓库推到 GitHub。
2. 仓库 **Settings → Pages → Build and deployment**
   - Source 选 `Deploy from a branch`
   - Branch 选 `main`，Folder 选 **`/(root)`**
   - 点击 Save
3. 稍等 1~2 分钟，访问 `https://<用户名>.github.io/<仓库名>/`。

> 想用 `/docs` 目录托管，把 `index.html`、`favicon.svg`、`assets/` 移进 `docs/`，Folder 改选 `/docs` 即可。
> 所有资源都是相对路径，放在仓库子路径下也能正常加载。

### 推送后的自动检查（CI）

`.github/workflows/static.yml` 在 push 到 `main`、开 PR 或手动触发时先跑 `test` job，全部通过且非 PR 时才进入 `deploy` 发布 Pages（只上传 `index.html`、`favicon.svg`、`.nojekyll`、`assets/`、`music/`）：

| 检查 | 命令 |
|---|---|
| JS 语法 | `node --check assets/*.js scripts/verify_words.cjs` |
| 词库自检 | `node scripts/verify_words.cjs`（缺字段 / 重复英文词 / 重复释义 / 重复故事 id / 空分类会 `exit 1`） |
| skill 单测 | `node --test skills/english-textbook-flashcards/tests/*.test.mjs` |
| 模板同步 | `index.html`、`assets/app.js`、`assets/style.css` 必须与 `skills/english-textbook-flashcards/templates/site/` 下同名文件一致 |

本地等价一行：

```bash
node scripts/verify_words.cjs && node --test skills/english-textbook-flashcards/tests/*.test.mjs
```

## 维护单词

`assets/words.js` 是生成产物，**不要手改**。词库以教材词表为底稿，由几份输入合成：

| 文件 | 作用 |
|---|---|
| `data/textbook-index.json` | 沪教牛津版 1–6 年级 12 册单元词表（每册 `source` 字段记录英语朗读宝公开页面 URL，含页面音标），生成核心词与 `grade / term / unit` 标签 |
| `assets/words.js`（上一次产物） | 作为图标、音标、释义与拓展词的来源；重复运行是幂等的 |
| `data/word-overrides.json` | 跳过词、英文名修正、人工音标、释义修正、隐藏分类（当前含 `military`） |
| `data/ipa-supplement.json` | 页面音标缺失时的英式音标人工补充（未绑定特定词典版本，见 [docs/SOURCES.md](./docs/SOURCES.md)） |
| `data/word-icons.json` | 人工 emoji 图标映射；功能词、抽象词保留首字母色块 |

改完输入后运行：

```bash
node scripts/build_words.mjs
```

生成器会打印 **缺失音标 / 缺失图标 / 重复中文释义** 三类告警：音标应保持 0 缺失，释义重复会自动加英文后缀兜底。音标按 `scripts/build_words.mjs:269-272` 的顺序取用：`word-overrides.json.ipa` → 上一次 `assets/words.js` → 页面音标 → `ipa-supplement.json`，再由 `normalizeIpa()` 统一为英式写法。

词条结构：

```js
{ en: 'apple', ipa: '/ˈæpl/', zh: '苹果', icon: '🍎',
  grade: 1, term: 2, unit: 5, unitTitle: 'What do you know about fruit?', level: 'core' }
```

- `level: 'core'` 表示教材词，带 `grade / term / unit`；`extension` 表示教材之外的拓展词，只在「拓展」筛选里出现
- 12 个教材分类的 `id` 为 `book-g{年级}t{学期}`（如 `book-g3t1`），页面按教材位置排序
- 分类级字段：`group`（`textbook` / `fun` / `school` / `life`）；`data/word-overrides.json` 的 `hiddenCategories` 当前含 `military`，生成时不输出该分类
- 音标优先英式；卡片默认不展示音标，点击后显示

`icon` 的三种写法，按「图物一致」优先选：

| 写法 | 用途 |
|---|---|
| `icon: '🍎'` | emoji 里**确实有**这个实物时首选 |
| `icon: 'assets/icons/xxx.svg'` | emoji 里没有的实物，用手绘 SVG（`scripts/make_icons.py` 生成） |
| `swatch: '#E23B3B'` | 颜色类单词，直接渲染真实色片 |

新增分类时，`id` 不要重复，`color` 建议沿用纸本风格的低饱和色系（见 `DESIGN.md`）。页脚的单词总数会自动统计。

## 维护场景对话

只改 `assets/scenes.js`：

```js
window.DIALOGUE_SCENES = [
  {
    id: 'morning',     // 保持唯一
    zh: '早上',
    en: 'Morning',
    icon: '🌅',
    color: '#F6A94D',  // 场景标签与播放按钮的主题色
    desc: '起床、问早、出门前的几句话',
    lines: [
      {
        who: 'Mom',
        en: 'Good morning, dear. Time to get up.',
        zh: '早上好，宝贝。该起床了。',
        notes: { morning: '/ˈmɔːnɪŋ/' },  // 可选：句中音标
      },
    ],
  },
];
```

`notes` 的键写句子中出现的单词（不区分大小写），值为音标；同一个词只在首次出现处标注。不加 `notes` 的行正常渲染，不影响朗读。

页脚的场景数量会自动统计；对话句子点击即可单独朗读，「播放全部」按顺序连读。`who` 是可选字段：填写后会按角色分配不同音色（如 Mom 女声、Tom 童声）；留空时该行不显示说话人（歌曲就是这样）。

分音规则（`assets/app.js` 的 `speakerProfile` / `pickCastVoice` / `castEntry`）：

- 角色性别来自 `who`：`Mom / Teacher / Lily` 女，`Dad / Doctor / Tom` 男，`Class / Everyone` 合唱
- 优先童声（Alfie / Bella / Maisie / Hollie / Noah 等）给小孩，成年音色给成年人；被占用的音色会大幅降权，一场对话里两个同学、两位大人都不会共用同一音色
- 系统没有童声时，小孩改用最清楚的空闲音色 + 轻微音高（1.1~1.14）塑形；音高抬得越高越容易出现“含混”的失真，所以整体音高上限压到 1.32，成人 0.8~1.0
- 句子的情绪由「场景 mood + 标点 + 情绪词」决定：感叹句更快更高、疑问句尾音上扬、省略号放慢、`sorry` 低沉、`Hurry / Look out` 更急；句间停顿也跟着变（感叹句紧、迟疑句留白）
- 调试：在地址后加 `?debug=cast`，控制台执行 `__castDebug.scene('washup')` 查看分音结果，`__castDebug.tone('Nice shot!', 'energetic')` 查看语气参数

## 维护英文歌曲

只改 `assets/songs.js`：

```js
window.SONG_LIBRARY = [
  {
    id: 'twinkle',                  // 保持唯一
    zh: '小星星',
    en: 'Twinkle Twinkle Little Star',
    icon: '⭐',
    color: '#7C86C7',
    desc: '最经典的哄睡童谣，句子短、重复多',
    audio: 'music/Twinkle Twinkle Little Star.mp3',  // 指向 music/ 下的文件
    rate: 0.78,                     // 整首连读的语速，建议 0.75~0.85
    lines: [                       // 完整歌词；没有就写 []
      { en: 'Twinkle, twinkle, little star,', zh: '一闪一闪小星星，', notes: { twinkle: '/ˈtwɪŋkl/' } },
      // …整首歌词逐句列完
    ],
  },
];
```

歌曲与场景对话共用同一套播放器样式与交互，多一个 `audio` 字段用于挂载音频、一个 `rate` 字段用于放慢朗读语速；句间停顿比对话更长，方便跟读。歌曲播放器不自动续播，一首播完即停。

音频放在仓库根目录的 `music/`，文件名原样写进 `audio` 即可（含空格也没问题，路径里出现单引号时用双引号包裹）。

**歌词规则：要么写完整，要么不写。** `lines` 留空数组时，播放器只展示音频并显示 `note` 提示（默认「纯享版」），不会出现「朗读歌词」按钮。目前 9 首传统童谣是完整歌词（公版依据与争议见 [docs/SOURCES.md](./docs/SOURCES.md)），15 首版权曲目只放音频——不摘录半首歌词。想给某首歌补歌词，把 `lines` 填成完整版本即可。

> ⚠️ `music/` 里的版权曲目已随仓库提交，公开仓库托管存在被投诉下架的风险；如要长期公开部署，建议换成已授权音源或把 `music/` 移出版本库。

## 维护英文故事

只改 `assets/stories.js` 的两个导出：

```js
window.STORY_LIBRARY = [
  {
    id: 'ugly-duckling',            // 保持唯一
    zh: '丑小鸭',
    en: 'The Ugly Duckling',
    icon: '🦢',
    color: '#8FB3C9',
    desc: '安徒生 · 被嘲笑的小鸭子，原来是一只白天鹅',
    sentences: [
      { en: 'Mother Duck sits on her eggs.', zh: '鸭妈妈坐在她的蛋上。' },
      // …
    ],
  },
];

// 生词音标：键 = 正文中真实出现的拼写（含 -s / -es 变形）
window.STORY_GLOSSARY = {
  duckling: '/ˈdʌklɪŋ/',
  // …
};
```

朗读时先读 `en` 标题，再逐句读 `sentences`；旁白用沉稳语气，引号里的对白会自动拆分、换角色音色并抬高语调。一篇读完即停，不会自动切到下一篇。正文渲染时会用 `STORY_GLOSSARY` 给命中词加音标，**键必须和正文拼写完全一致**（`duckling` 匹配不到 `ducklings`）。

## 浏览器兼容

语音朗读依赖浏览器内置的 Web Speech API 与系统英文语音包，歌曲播放依赖 HTML5 `<audio>`：

- **推荐浏览器**：Chrome、Safari、Edge（桌面与移动端均可）
- **可能无声**：华为自带浏览器、微信 / QQ / 钉钉 / 支付宝 / 微博内置浏览器、UC、夸克、小米浏览器等。这类内核常常没有英文语音包，表现为「点了没声音」
- **发音人自动优选**：默认按「自然音 > 在线音 > 本机音、英式优先」排序，Edge 的 Libby / Sonia / Ryan 等在线自然音会优先于老式 SAPI 音色；右上角 🔊 下拉可手动切换，选择记在 `localStorage`（`flashcard:voice`）
- **在线音兜底**：在线自然音断网或超时（3.5 秒未发声）时自动退回下一个英文音色；英文音色全部不可用时，再退回**系统默认音色**（通常是本地中文音色读英文，会带口音但至少有声音）；上次真正出声的音色记在 `flashcard:voiceGood`，下次直接用；打不通的在线音色记在 `flashcard:voiceBad`（6 小时有效）不再重试
- **页面内的兜底**：
  - 识别到上述弱环境，或浏览器完全没有 Web Speech API 时，页面底部弹出提示条，附「复制本页链接」方便换浏览器打开；点「知道了」后不再主动弹出（记在 `localStorage`）
  - 语音调用本机音 1.8 秒仍未开始、或触发「非主动打断」类错误时，判定为不可用并提示；但这只是**冷却 15 秒**，不是整页判死刑，之后会自动重试（下一次能出声就自动恢复）
  - 场景对话「播放全部」、故事朗读同样逐次换音色重试（同一句最多试 3 次），不会因为一个在线音色卡住而整段静默
  - 本机实测示例（Windows Chrome）：只有 Google 在线英文音色且网络打不通 → 第一次点单词约等 10 秒后会兜底到系统中文音色，之后（包括刷新后）直接用这个能出声的音色；想听地道的英式自然音，建议用 Edge（Microsoft Sonia / Ryan / Libby）或在系统里安装英语语音包
  - 歌曲音频加载失败、自动播放被拦截时分别给出提示（检查网络 / 手动点 ▶）

## 说明

- 所有知识点（词表、音标、释义、对话、歌词、故事、图标、学习参数）的出处、核验方式与局限，统一见 **[docs/SOURCES.md](./docs/SOURCES.md)**；教材词表来自第三方公开页面，非出版社官方授权版本，正式用于课堂前请以学校实际用书复核。
- 发音依赖系统语音包，Chrome / Edge / Safari 均可；离线状态下音色取决于本地 TTS。
- 页面无任何网络请求（字体使用系统栈，图像用 emoji 与本地 SVG），断网或国内环境都能正常打开。
- 仓库内的 `src/`、`package.json`、`public/` 等是早期 Next.js 版本的实现，静态站点完全不依赖它们；如需精简仓库，可以删除 `src/`、`public/`、`package.json`、`pnpm-lock.yaml` 及 Next.js 构建配置，但请保留 `assets/`、`data/`、`scripts/` 和 `server.cjs`。旧版说明见 [README.nextjs.md](./README.nextjs.md)。
