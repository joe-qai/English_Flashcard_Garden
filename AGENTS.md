# 项目上下文 · 英文闪卡园（Flashcard Garden）

## 技术栈与运行方式

- **纯静态站点**：HTML / CSS / 原生 JavaScript，无框架、无构建、无后端、无外部依赖。
- 双击 `index.html` 即可打开，也可用零依赖静态服务器 `node server.cjs`（默认 `http://localhost:5000`）。
- 托管在 GitHub Pages（仓库 `joe-qai/English_Flashcard_Garden`），push 到 `main` 后由 `.github/workflows/static.yml` 先跑测试再自动发布。
- 仓库根目录下的 `src/`、`public/`、`package.json`、`pnpm-lock.yaml`、Next.js 配置等是早期 Next.js 版本遗留，静态站点**完全不依赖**，不要往这些目录加新功能。

## 项目概述

面向小学生的英语学习工具，词表对齐**沪教牛津版小学 1–6 年级教材单元**：1572 个词（1069 核心词 + 503 拓展词），另有 41 个场景对话、24 首英文歌（9 首带歌词）、33 篇中外故事与互动游戏。英式发音与拼写，深浅色主题、中文开关、`localStorage` 记忆学习状态。

## 内容来源与依据（写文档前必读）

- 所有知识点（词表、音标、释义、对话、歌词、故事、图标、学习参数）的出处、可核验路径与局限，统一见 **[docs/SOURCES.md](./docs/SOURCES.md)**。
- 教材核心词来自第三方公开词表（英语朗读宝 `yyld.51jiaoxi.com`，每册 URL 在 `data/textbook-index.json` 的 `source` 字段），非出版社官方授权版本；拓展词、场景对话为本项目的整理/原创内容；故事为公版文学与传统故事的简化改写。
- **新增或修改文档时，涉及知识点的来源必须有仓库内文件路径、脚本或外部公开链接支撑；无法追溯的说法不要写，宁可标注「本项目整理 / 改写」并说明局限。**

## 关键入口与核心模块

| 文件 | 职责 |
|---|---|
| `index.html` | 页面骨架：顶栏（CN / 游戏 / 音色选择 / 主题）、5 个 Tab、学习进度面板、今日复习条、游戏区 |
| `assets/app.js` | 全部交互逻辑（IIFE，无模块打包）：主题、Tab、单词渲染与 SRS、语音朗读与兜底、场景/歌曲/故事播放器、游戏、进度面板 |
| `assets/style.css` | 全部样式；设计基调见 `DESIGN.md` |
| `assets/words.js` | 单词数据源，**由 `scripts/build_words.mjs` 生成，勿手改** |
| `assets/scenes.js` / `songs.js` / `stories.js` | 场景对话 / 歌曲 / 故事数据源（可直接编辑） |
| `assets/icons/*.svg` | 手绘实物图标（emoji 画不对或没有的词） |
| `assets/qr-project.png` | 周报卡片右下访问本站的静态二维码（`docs/SOURCES.md` 不依赖在线二维码服务） |
| `server.cjs` | 零依赖静态服务器（部署 / 本地预览） |

## 数据流水线（改词库）

`assets/words.js` 由以下输入合成，改完输入后跑 `node scripts/build_words.mjs`：

- `data/textbook-index.json`：12 册教材单元词表（含页面音标）
- `data/word-overrides.json`：跳过词、英文名、人工音标与释义修正、隐藏分类
- `data/ipa-supplement.json`：缺失音标的英式补充
- `data/word-icons.json`：人工 emoji 图标映射
- 上一次的 `assets/words.js` 作为图标/音标/释义/拓展词的来源（幂等）

词条结构：`{ en, ipa, zh, icon, pos, grade, term, unit, unitTitle, level }`，`level: 'core'` 为教材词，`extension` 为拓展词。图标写法：`emoji` / `assets/icons/xxx.svg` / `swatch: '#E23B3B'`（颜色类色片）。

## 学习状态（localStorage）

所有 key 以 `flashcard:` 开头，纯前端存储、无后端同步：

- `theme` / `grade` / `zh` / `voice` / `voiceGood` / `voiceBad` / `gameScore`：界面与音色偏好
- `seen`：点开过的词（生词小红点）
- `srs`：Leitner 5 盒掌握度（1/2/4/7/15 天），`{ en: { box, right, wrong, due, last } }`
- `wrong`：错词本，`{ en: { count, streak, last } }`，连续答对 2 次移出
- `daily`：每日学过的词，`{ 'YYYY-MM-DD': ['apple', ...] }`，保留 60 天
- `goal`：今日目标（默认 10）

## 语音朗读约定

- 统一走 Web Speech API（`speechSynthesis`），英式 `en-GB` 优先；右上角 🔊 可手动选音色。
- 在线音色超时（3.5 秒）会自动换下一个英文音色；全部不可用时退回系统默认音色；上次真正出声的音色记在 `flashcard:voiceGood`，打不通的在线音色记在 `flashcard:voiceBad`（6 小时有效）。
- 失败只是 15 秒冷却而非整页判死刑，下一次成功出声即自动恢复；场景「播放全部」与故事朗读有看门狗，会重试同一句换音色。
- 诊断语音问题时优先用真实 Chrome/Edge 的 CDP 发带用户手势的点击；内置浏览器往往没有英文语音，测不出真实声音。

## 校验、测试与协作约定

```bash
node --check assets/app.js
node scripts/verify_words.cjs                                   # 词库自检，有硬错误 exit 1
node --test skills/english-textbook-flashcards/tests/*.test.mjs # 38 项单测
```

- **模板同步**：`index.html`、`assets/app.js`、`assets/style.css` 必须与 `skills/english-textbook-flashcards/templates/site/` 下的同名文件保持一致；CI 会校验，改完记得 `cp` 同步。
- **CI**：`.github/workflows/static.yml` 在 push 到 `main` 与 PR 时运行 `test` job（语法 / 词库 / skill 单测 / 模板同步），通过后才部署 Pages。
- **不做大重构**：在没有重大错误时不拆分 `app.js` 或抽语音单例，优先小步增量改动并靠 CI 测试保障质量。
- **完成后及时推送**：每轮改动验证通过后 commit 并 push 到 `main`，让 GitHub Pages 自动发布；GitHub token 在 Windows 用户环境变量 `GITHUB_TOKEN` 中（bash 会话不继承，需用 PowerShell 读取后临时传给 git，不要写进仓库配置）。

## 项目自带 Skill

`skills/english-textbook-flashcards/` 是仓库内的流水线技能：导入新册、只读校对、空目录建站，含 `profiles/hjbsz.json`（沪教牛津版档案）、脚本与测试。可直接命令行调用 `node skills/english-textbook-flashcards/scripts/<name>.mjs`；详细说明见该目录的 `SKILL.md` 与 `docs/specs/`。
