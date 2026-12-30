# 英文闪卡园 · 项目盘点与学习体验优化建议

> **历史盘点**：记录 2026-12-28 当时的项目状态与改进建议，文中「剩余优化项」「CI 不跑测试」「部署上传整个仓库」等结论已随时间变化，部分已完成。当前功能、来源依据与状态请以 [README.md](../README.md) 和 [docs/SOURCES.md](../docs/SOURCES.md) 为准。

> 盘点时间：2026-12-28（进度更新：2026-12-29）　范围：仓库 `English_Flashcard_Garden`（main 分支）

---

## 〇、进度盘点（2026-12-29）

**已完成**：

- ✅ P0-1 间隔重复（Leitner 1/2/4/7/15 天）+「今日复习」入口
- ✅ P0-2 错词本 + 加权出题（错词 50% / 到期 30% / 其余 20%，连对 2 次移出）
- ✅ P0-4 学习进度面板（进度条 / 今日目标 / 连续打卡 / 7 天柱状图 / 成长阶段）
- ✅ P1-7 新题型：🔊 听音选词、⌨️ 拼写单词（首末字母提示）
- ✅ 语音健壮性：失败后换音色兑底 + 15 秒冷却自动恢复 + 播放全部看门狗（root cause：机器只有 Google 在线英文音色且网络不通）
- ✅ P2 CI：push 先跑测试（语法 / 词库 / skill 单测 / 模板同步）再部署 Pages
- ✅ README 数字与描述对齐

**剩余（见第四节未勾选项 + 新增）**：

1. **AGENTS.md 重写**：仍在描述旧 Next.js 架构（Next.js 16 / src/app/page.tsx / pnpm 规范），与纯静态站点完全不符，会误导后续接手的 agent；README 已修，AGENTS.md 漏了。
2. **恢复搜索**：1572 词 + 41 场景 + 33 故事没有搜索入口（旧版有，`style.css` 还留死代码 `.search-wrap{display:none}`）。
3. **语音调速**：全局语速 0.75 / 0.85 / 1.0 切换，存 localStorage。
4. **PWA 离线**：manifest + Service Worker，可安装到桌面、断网可用。
5. **卡片性能**：grade=all 时一次渲染 1572 张卡 + 1572 个 `<img>` 请求；给卡片图加 `loading="lazy"`，必要时按年级分批渲染。
6. **music/ 64MB 版权曲目**：公开仓库托管有下架风险，建议换授权音源或外链（README 已警告）。
7. **仓库瘦身决策**：`src/`、`public/`、`package.json`、`pnpm-lock.yaml`、next 配置等 Next.js 遗留是否删除。
8. CI 补 `pull_request` 触发；localStorage 加 schema 版本号；`?v=` 版本号自动化。
9. P0-5 数据导出导入（曾决定暂缓，可随时捡回）。

---

## 一、这个项目是做什么的

**英文闪卡园（Flashcard Garden）** 是一个面向小学生的**纯静态英语学习站点**：词表对齐**沪教牛津版小学 1–6 年级教材单元**，双击 `index.html` 就能用，也可以直接托管到 GitHub Pages。

核心卖点：

| 模块 | 内容 | 交互 |
|---|---|---|
| 单词 | 1572 个词（核心词 1069 + 拓展词 503），按 12 册教材的「年级 / 学期 / 单元」排列 | 卡片含实物图 + 英文 + 中文；点开显示音标并用 Web Speech API 朗读（英式），生词有小红点 |
| 情景 | 41 个场景对话 | 按 `who` 分角色分配音色，带情绪语调，可整篇连读 |
| 音乐 | 24 首英文歌（9 首公版童谣带完整歌词，15 首版权曲目仅音频） | `<audio>` 播放 + 逐句跟读朗读 |
| 故事会 | 33 篇双语故事（安徒生 5 / 伊索 10 / 格林 9 / 中国故事 9） | 中英逐句对照，对白自动换角色音色，生词标音标 |
| 游戏 | 英文→中文、中文→英文两种题型 | 20 题一轮，记录正确率、最长连对 |

其它：全局中文开关（`CN`）、深色模式、年级记忆、发音人选择、弱浏览器兼容提示、`?debug=cast` 分音调试。

### 技术形态

- **主交付**：无框架、无构建、无后端的静态站点 —— `index.html` + `assets/`（app.js 2007 行 / style.css 829 行 / words.js / scenes.js / songs.js / stories.js / 200+ 手绘 SVG 图标）+ `server.cjs` 零依赖静态服务器（端口 5000）。
- **内容流水线**：
  `data/textbook-index.json` + `word-overrides.json` + `ipa-supplement.json` + `word-icons.json`
  → `scripts/build_words.mjs`（生成 `assets/words.js`，并校验音标 / 图标 / 释义）
  → `scripts/verify_words.cjs`（词库自检）。
- **项目自带 Skill**：`skills/english-textbook-flashcards/`（7 个脚本 + 模板 + 参考文档 + 38 个 `node:test` 测试，全部通过）。三种模式：
  1. **导入**：一句话（如「整理三年级上」）→ resolve → fetch → merge 预览（默认 dry-run）→ 确认后 `--write` → build → audit；
  2. **校对**：只读体检，五类检查，输出 `reports/audit-g{grade}t{term}.md`；
  3. **建站**：`scaffold.mjs --target <空目录>` 一键生成同款站点骨架。
- **遗留部分**：`src/`、`package.json`、`pnpm-lock.yaml`、`public/` 是早期 Next.js 版本（770 词、en-US 朗读），静态站点完全不依赖它；`scripts/validate.sh` 仍在跑 Next.js 的 lint/tsc/stylelint。

---

## 二、现状体检清单

### 数据健康度（好）
- 1572 个词：`en` / `zh` 无重复，核心词 100% 带年级，音标 0 缺失，`missing fields 0`。
- 41 个场景、24 首歌、33 篇故事、133 条故事生词音标，故事 id 无重复。
- 自带 skill 测试 38/38 通过；模板与主站点的 `app.js` / `style.css` 完全一致。

### 需要修正的小问题
| # | 问题 | 位置 | 建议 |
|---|---|---|---|
| 1 | 文档数字漂移：README 写「1577 个单词」「28 个场景对话」，实际 1572 词 / 41 场景 | `README.md` | 改为 1572 / 41（或改成由 `verify_words.cjs` 输出） |
| 2 | `AGENTS.md` 仍是旧版 Next.js 描述（按水果/颜色等 7 类场景分类） | `AGENTS.md` | 改写为「静态站点为主交付、Next.js 为遗留」 |
| 3 | `index.html` 里静态占位数字是旧值（1577 / 770），无 JS 时会显示错 | `index.html` L50、L153 | 同步为 1572，或留 0 并加 `<noscript>` 说明 |
| 4 | 项目自带 skill 未注册到当前 agent：`skills_list` 里查不到 `english-textbook-flashcards` | 全局挂载 | 见第四节「如何调用」 |
| 5 | 部署 workflow 把**整个仓库**（含 `skills/`、`src/`、`docs/`、64MB `music/`）都上传 Pages | `.github/workflows/static.yml` | 只上传 `index.html`、`favicon.svg`、`.nojekyll`、`assets/`、`music/` |
| 6 | CI 不跑测试：push 只部署，不验证 skill 测试与 `verify_words.cjs` | `.github/workflows/` | 加一个 `verify` job |
| 7 | 15 首版权曲目（64MB）随仓库公开托管有下架风险（README 已注明） | `music/` | 换原创音源（可用 `store:yinshu-ai-music`）或移出版本库 |
| 8 | `notes` 音标键写错会静默失效（键必须与句中拼写一致，故事 glossary 同理） | `scenes.js` / `songs.js` / `stories.js` | 在 `verify_words.cjs` 里加一条「notes 键是否出现在句中」的检查 |

### 学习机制现状（主要短板）
- 学习状态只有：`flashcard:seen`（点开过=已读）、`flashcard:gameScore`（单局最高答对数）、`grade` / `theme` / `voice` / `hideZh`。
- **没有**：错词记录、复习调度、掌握度、每日目标、打卡连续天数、学习进度统计、数据导出。
- 游戏：只受年级筛选影响，从词池里**纯随机抽 20 题**，错题没有加权，没有「只练错词」。
- 页面一次性渲染 1572 张卡片（无分页/虚拟化），移动端首屏压力较大；`<audio>` 已设 `preload="metadata"`（不错）。
- 没有 `manifest.json` / service worker，虽然离线可用但不能「安装到桌面」。

---

## 三、本 agent 可用的 Skill 清单（与本项目的结合点）

### A. 内置能力（`builtin:*`，按需加载后通过 `skills_call` 调用）

| Skill | 能为本项目做什么 | 调用方式 |
|---|---|---|
| `builtin:loomy-browser-control` | 打开 `index.html` 实际点击、截图验收（改完页面后必用） | 加载后 `skills_call` 调用 browser |
| `builtin:loomy-websearch` | 抓新册公开词表、核对教材单元与音标 | 本轮已加载，直接 `websearch` |
| `builtin:loomy-image` | 图标识图/生成（现有图标是 `make_icons*.py` 手绘 SVG，一般不需要） | 加载后 `skills_call` |
| `builtin:loomy-skill-creator` | 把「学习闭环」或「新出版社档案」沉淀成可复用技能 | 加载后按其流程创建并安装 |
| `builtin:loomy-app-skills` | 安装/管理技能、从 GitHub 添加自定义连接器 | 加载后 `skills_call` |
| `builtin:loomy-app-shares` | 把校对报告 / 站点生成可访问分享链接 | 加载后 `skills_call` |
| `builtin:loomy-app-schedule` + `builtin:loomy-remote-send` | 做「每日 10 词」学习提醒，推送到微信/飞书 | 分别加载后调用 |
| `builtin:loomy-video` / `app-points` / `app-appearance` / `app-pet` | 与本项目关系不大 | — |

### B. 商店技能（`store:*`，`skills_load` → `skills_call`）

| Skill | 适用场景 |
|---|---|
| `store:huashu-desgin`（花叔设计） | 如果要做新版页面、学习看板、落地页，按规范必须优先用它 |
| `store:xlsx` / `store:pdf` / `store:loomy-docx` / `store:loomy-ppt` | 导出词表、校对报告、给老师/家长的说明文档或汇报 |
| `store:office-file-routing` | 批量办公文件任务时先路由 |
| `store:yinshu-ai-music` | **生成原创儿歌**，替换 15 首版权曲目，彻底解决音乐版权风险 |
| `store:deep-research` | 研究课标/教材版本差异，为扩展多出版社做依据 |
| `store:guizang-social-card-skill` / `store:xhs-card-generator` | 做分享卡片、宣传图文（可选） |
| `store:record-and-replay` | 录一段浏览器操作沉淀成技能（如「新册导入」演示） |
| `store:email-drafter` | 给家长发学习周报邮件（可选） |
| `learned:github-claude-skills-local-install` | 安装 GitHub 上的第三方教学类 skill |
| 不相关：`stock-review-and-earnings`、`mail-process`、`news-market`、`project-astrology`、`agent-mbti`、`gov-docx-gongwen`、`douyin-hot-trend` | — |

### C. 项目自带 Skill：`skills/english-textbook-flashcards`

**目前不在本 agent 的可用技能目录里**（`skills_list` 查不到），两种用法：

1. **直接命令行调用**（不依赖挂载）：
   ```bash
   node skills/english-textbook-flashcards/scripts/resolve.mjs "三年级上"
   node skills/english-textbook-flashcards/scripts/audit.mjs --root . --grade 3 --term 1
   node skills/english-textbook-flashcards/scripts/merge_textbook.mjs --root . --grade 4 --term 2   # dry-run
   node skills/english-textbook-flashcards/scripts/build.mjs --root .
   node skills/english-textbook-flashcards/scripts/scaffold.mjs --target <空目录>
   node --test "skills/english-textbook-flashcards/tests/*.test.mjs"
   ```
2. **挂载为全局技能**（让 agent 一句话触发）：
   - Windows junction 到 `~/.config/opencode/skills/english-textbook-flashcards`（SKILL.md 有命令）；
   - 或加载 `builtin:loomy-app-skills`，从本地目录安装这个含 `SKILL.md` 的目录。

---

## 四、增强「学习机动性」的具体方案

> 理解「学习机动性」= 学习**动力**（想学）+ 学习**灵活性/自适应**（跟着孩子水平走）+ **互动性**。全部可纯前端实现，数据存 `localStorage`，不引入后端、不破坏 GitHub Pages 托管。

### P0 · 学习闭环（最推荐，收益最大）

**1. 掌握度 + 间隔重复（Leitner 盒）**
- 每词一条记录：`flashcard:srs` → `{ "apple": { box: 1, right: 0, wrong: 0, last: 1766..., due: 1766... } }`
- 卡片点开后多两个小按钮「认识 ✓ / 不认识 ✗」：
  - 认识：`box+1`，下次复习间隔 1 / 2 / 4 / 7 / 15 天；
  - 不认识：回到 `box 1`，当天再出现。
- 单词页顶部加「今日复习 N 词」入口，只出 `due <= today` 的词；年级筛选保留。

**2. 错词本 + 错题加权出题**
- 游戏答题时写 `flashcard:wrong`（答错次数、最近错的时间）；答对 2 次移出。
- `startGame()` 的抽题池改为：错词 50% + 未掌握 30% + 新词 20%，并在游戏页加「只练错词」模式。
- 改造点集中在 `assets/app.js` 的 `getGamePool()` / `startGame()` / 答题回调（约 L1810–1930），改动小、不影响其他模块。

**3. 三种新题型（复用现有 speak）**
- 「听音选词」：播放单词发音，四选一选英文（练听力，不需要看字）；
- 「看中文拼英文」：输入框拼写，带字母提示；
- 「卡片自测」：先只显示中文/图，点「翻面」看英文。
- 在 `index.html` 的 `#game-mode` 下拉里加选项即可。

**4. 学习进度面板（游戏页或顶栏弹层）**
- 已读 / 学习中 / 已掌握 三档数量；今日目标（默认 10 词）进度条；连续打卡天数（按日期写 `flashcard:daily`）；本周正确率。
- 「闪卡园」主题：答对浇灌小苗，打卡解锁徽章（纯 CSS/emoji，无需素材）。

**5. 学习数据导出 / 导入**
- 面板里一个「导出 JSON」+「导入」按钮，换设备/清缓存不丢进度；再给一个「复制学习周报」文本，方便发给家长。

### P1 · 体验与灵活性

**6. 每日提醒（可选，不污染静态站点）**
- 站点内：打开时若今日未达标，顶部轻提示「今天还有 6 个词没复习」；
- 站点外：用 `builtin:loomy-app-schedule` 建每天 19:00 计划任务 + `builtin:loomy-remote-send` 推送微信/飞书。

**7. 语音调速 & 跟读**
- 顶栏或设置里加「慢 / 正常 / 快」三档，写入 `flashcard:rate`，统一乘到 `utter.rate`；
- 逐句「跟读」：读完停 2 秒再读下一句（现有连读已接近，加一个间隔开关即可）。

**8. PWA 离线安装**
- 加 `manifest.webmanifest` + 轻量 service worker（缓存 `index.html` / `assets/*`；`music/` 不缓存或按需缓存），手机可「添加到主屏幕」，断网也能用。

**9. 渲染性能**
- 1572 张卡片一次性渲染：按「当前年级 + 分批加载（每次 120 张，滚动到底加载更多）」改造 `renderWords()`，移动端首屏明显更快。

**10. 无障碍与低龄友好**
- 大字号模式、卡片点击区域加大；「只看生词」筛选开关（配合 `seen`）。

### P2 · 内容与工程

| 项 | 做法 |
|---|---|
| 修文档漂移 | README 数字、AGENTS.md 描述、`index.html` 占位数字 |
| 清理遗留 Next.js | 删或移入 `legacy/`；`scripts/validate.sh` 改成 `node --test` + `verify_words.cjs` |
| CI 校验 | 新增 workflow：push/PR 时跑 skill 测试 + `verify_words.cjs` + 音标键检查 |
| 部署瘦身 | Pages 只上传站点必要文件 |
| 版权曲目 | 用 `store:yinshu-ai-music` 生成原创儿歌替换，或把 `music/` 移出公开库 |
| 扩展 skill | ① 加「notes 键有效性 / 场景-歌曲-故事计数」校验；② 新增出版社 profile（人教 PEP / 外研版）；③ 加「学习数据报告」脚本 |
| 模板同步 | 每次改站点后同步 `skills/.../templates/site/` 并补测试（目前只有占位数字差异） |

---

## 五、建议的落地顺序

1. **先做 P0 的 1 + 2**（间隔重复 + 错词加权）：只改 `assets/app.js` 与 `index.html`，约 150–250 行，收益最大，不动数据结构。
2. 再做 P0 的 4 + 5（进度面板 + 导出导入），让学习成果「看得见、带得走」。
3. P1 挑 7、9 做体验优化；P2 先修文档与 CI，成本极低。
4. 所有站点改动完成后：同步 `templates/site/` → 跑 skill 测试 + `verify_words.cjs` → 用浏览器控制打开 `index.html` 实际点一遍验收。

> 2026-12-29：P0 已落地（除导出导入），P1 完成新题型；剩余项见「〇、进度盘点」。按「无重大错误不重构」的约定，语音单例重构等大动作暂不推进。
