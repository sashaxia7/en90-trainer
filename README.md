# EN90 训练台

技术型售前英语训练台：精读、听句、速记词块、复述、跟读、中译英、AI 客户对练与反馈本。

- **手机访问**：https://sashaxia7.github.io/en90-trainer/
- **手机使用说明**：[使用说明.md](使用说明.md)
- **当前版本**：v2.1.0
- 纯静态单页，无构建步骤；推送到 `main` 后 GitHub Pages 自动发布。

## 主要能力

- PWA：桌面图标、Service Worker、HTTPS；学习数据存本机浏览器。
- 固定训练内容预生成 Microsoft Natural 音频（Ava / Guy，共 1078 条，位于 `audio/`，映射在 `audio-map.js`），优先播放；未收录文本和 AI 动态回复回退到 DeepSeek TTS 或浏览器 TTS。
- 语音输入：DeepSeek ASR 优先（浏览器 Web Speech 作为可选）。
- 数据：导出/导入 JSON；导入按条目合并；API Key 不写入备份、不进入仓库。
- 反馈本：自动带当前页面和最近播放句子，可复制、分享、导出 Markdown/JSON；反馈只存本机。
- 旧版 Windows 本地服务 `server.py` / `启动.cmd` 仍保留，但手机 PWA 不依赖它。

## 目录

| 路径 | 说明 |
|---|---|
| `index.html` / `styles.css` | 页面与样式 |
| `app.js` | 全部交互逻辑（约 4 千行，无框架） |
| `data.js` | 课程素材（听块、对话、词块、测评等） |
| `config.js` | 默认 Base URL / 模型；**不放 API Key** |
| `audio/` + `audio-map.js` | 固定训练句子的预生成自然语音与索引 |
| `sw.js` / `manifest.json` / `icons/` | PWA 壳 |
| `server.py` / `启动.cmd` | 旧版电脑本地服务 |

## 数据与隐私

- `data/`（个人进度）、`restore-words.json`、API Key 均被 `.gitignore` 排除，不进入公开仓库。
- 手机上的学习记录只在当前浏览器本地；换设备或清浏览器数据前请导出 JSON 备份。
- 反馈本只存本机，只有手动复制/分享/导出后才会离开手机。

## 维护说明

- 固定句子音频已覆盖 60 听块、105 句对话、60 句中译英、82 词块、体检/测评/精读验收等。若修改 `data.js` 中的固定文案，新句子会自动回退到 DeepSeek/系统 TTS；要恢复最佳音质，需要重新生成对应音频并更新 `audio-map.js`。
- 版本号在 `app.js` 顶部的 `APP_VERSION`；Service Worker 缓存名在 `sw.js` 的 `SHELL_VERSION`。
- 修改后推送 `main`，手机联网重新打开同一网址自动更新；无需重装。
