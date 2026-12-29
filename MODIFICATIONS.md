# 修改记录（MODIFICATIONS）

- **修改版名称**：铁蛋系统（Tiedan）· GDDXX-Jarvis 开源修改版
- **原项目**：shitoudaidi/GDDXX-Jarvis（https://github.com/shitoudaidi/GDDXX-Jarvis），作者 shitoudaidi 及贡献者
- **基于版本**：官方 `2.0.4`（原仓库 `main` 分支最新提交，见 git 历史）
- **许可证**：GNU GPL-3.0（原项目与本修改版相同）
- **修改日期**：2026-12-27 ～ 2026-12-29
- **声明**：本仓库为非官方修改版（Fork），原项目著作权归原作者所有；修改部分按 GPL-3.0 发布。

## 一、后端（`jarvis/`、`app/`）

| 模块 | 修改 |
|---|---|
| `brain.py` / `plugins/harness/brainlink.py` | BRAIN 改走本地 / 自定义 OpenAI 兼容模型或 DeepSeek；流式回复、工具调用、超时重试；中文提示词与回复长度限制；新闻 / 天气确定性回复 |
| `wake.py` / `wakeword.py` / `engine.py` / `models.py` | 唤醒词改为「铁蛋」并扩展近音词；修复回环回声被误当新指令导致的重复回答；支持「直接打断」开关与冷却；中文 KWS |
| `aec.py` | 自适应估计回环延迟（互相关），动态修正 APM 延迟 |
| `tts.py` | 新增 MOSS / 经典金属 / 原声三种风格本地 DSP 后处理 |
| `news.py`（新增） | 中国新闻网 RSS / 站内检索 / GDELT 备源；热榜聚合、去重轮播、搜索、正文抓取与追问 |
| `weather.py`（新增） | Open-Meteo 免密钥天气；多城市轮播、城市搜索（Open-Meteo + Nominatim）、高德优先 |
| `console.py`（新增）、`settings.py` | 控制台状态 / 保存 / 动作；系统参数、天气、插件配置、日程 / 汇报、技能、声纹、记忆、系统报告 |
| `generalskills.py`（新增） | 通用技能：时间、计算器、单位换算、随机选择、定时提醒、打开网页 |
| `skins.py`（新增） | 在线皮肤目录与下载（DaisyUI / Catppuccin / Agent 战术大屏配色）、校验、本地保存 / 导入 / 删除 |
| `schedule.py` / `review.py` / `skills.py` / `agents.py` / `tools.py` / `service.py` | 日程备注与增删改、工作汇报、技能库调度台、Agent 状态检测、WebSocket 新消息（`skin_*`、`syscfg_*`、`open_url` 等） |
| `platforms/generic.py` | 手势识别改用 MediaPipe Tasks `HandLandmarker` |
| `plugins/earth.py` / `plugins/earth_migration` / `hud/demos/earthwatch.js` | 卫星帧压缩（float32 + base64）避免 WebSocket 1009；新闻详情、演示包下载状态修复 |
| `app/launch.py` / `app/window.py` / `app/install.py` | Windows WebView2 `--no-sandbox` 兼容；窗口 / 安装页标题与文案更名「铁蛋系统」 |
| `INSTALL.md`、`tools/apply_tiedan.py`（新增） | 安装说明；把修改版源码覆盖到已安装的上游目录的脚本（自动备份、不删文件、可 dry-run） |
| `platform/win/tiedan.iss`、`build_tiedan.ps1`、`tiedan.ico`（新增） | 修改版 Windows 一键安装包打包脚本与图标（内置修改版源码 + Python 3.12.7 运行时；上游 `jarvis.iss` / `build.ps1` 保留未动） |

## 二、前端（`hud/`）

- 全系统可见文案中文化并更名为「铁蛋系统」；控制台 7+ 页面（总览 / 系统参数 / 天气与位置 / 插件 / 功能卡片 / 面板与数据 / 技能库 / 关于）。
- 左侧 Agent 面板紧凑化；面板重排：今日安排移至工作汇报下方，原位置改为滚动「新闻简报」；开机直接进入全功能界面。
- 天气三地滚动轮播 + 城市搜索；今日安排快速添加 / 点击完成；工作汇报统计与备注。
- 皮肤系统：皮肤面板新增「核心」直选区；新增 `skin-store.js` 皮肤工坊（在线库、链接安装、本地导入、自定义配色）；`cores/extra.js` 与 `cores/extra2.js` 新增 7 个原创核心。
- 3D 拆解库渠道按钮、筛选计数、通知与空状态修复；顶栏按钮精简为「3D」。
- `settings.js`「关于」页新增原作版权声明、GPL-3.0 许可与修改说明。

## 三、未包含的内容

- 不包含任何个人配置、API Key、记忆、日程、声纹、模型文件、安装包或备份文件（`*.bak-*`、`__pycache__` 等均已清理，`.gitignore` 已补充）。
- 原项目第三方组件与模型继续遵循各自许可（见 `NOTICE.md`），不随本仓库重新分发。

## 四、说明

原项目 `README.md` 正文保留在下方，用于说明原有安装与使用方式；如原项目文档与修改版说明冲突，以本文件与修改版 README 顶部声明为准。
