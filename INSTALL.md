# 安装说明 · 铁蛋系统（Tiedan）2.0.4 修改版

> 本文档说明如何在本机得到与本仓库源码一致的「铁蛋系统」。
> 上游原项目：[shitoudaidi/GDDXX-Jarvis](https://github.com/shitoudaidi/GDDXX-Jarvis)（GPL-3.0）。版权与来源见 [README](README.md)、[NOTICE.md](NOTICE.md)。

## 重要说明：Release 里的 `.exe` 是什么

GitHub Releases 中附带的 `Tiedan-2.0.4.exe`（31.5 MB，本地原文件名 `铁蛋系统Tiedan-2.0.4.exe`，上传后 GitHub 会把附件名转为 ASCII）**是上游官方安装器 `Jarvis-Setup-2.0.4.exe` 的改名副本**，只负责准备运行环境：

- 安装 Python 运行时、创建 `venv`、安装依赖；
- 首次打开时自动下载约 1 GB 语音模型（国内镜像优先）；
- 它**不包含**本仓库的修改版源码（唤醒词「铁蛋」、中文界面、皮肤工坊、新核心、天气/新闻等）。

所以安装分两步：**① 运行安装器 → ② 运行 `tools/apply_tiedan.py` 把修改版源码覆盖进去**。两步完成后即得到与本仓库完全一致的版本（源码逐文件一致）。

## 系统要求

| 项目 | 要求 |
|---|---|
| 系统 | Windows 10 / 11 64 位（macOS 12+ 可用下方「方式二」源码安装） |
| 磁盘 | 安装包 ~32 MB + 运行环境/模型 ~2.5 GB |
| 网络 | 首次安装需联网（PyPI 国内镜像、模型镜像）；使用 DeepSeek 等云端大模型需网络，使用 LM Studio 本地模型可离线 |
| 大模型（BRAIN） | 支持工具调用（function calling）：DeepSeek `deepseek-chat`、通义 `qwen-plus`、智谱 `glm-4-flash`，或本地 LM Studio / Ollama（OpenAI 兼容接口） |

## 方式一：Windows 一键安装器 + 修改版源码（推荐普通用户）

### 第 1 步：运行安装器

1. 从 [Releases](../../releases/latest) 下载 `Tiedan-2.0.4.exe`；
2. 双击安装（不需要管理员权限），安装到 `%LOCALAPPDATA%\Jarvis`（即 `C:\Users\<你>\AppData\Local\Jarvis`）；
3. 首次打开会自动准备 Python 组件并下载约 1 GB 语音模型，等进度页显示完成；
4. 完成后**完全退出** Jarvis（托盘图标右键退出），继续下一步。

### 第 2 步：覆盖修改版源码

下载本仓库源码（`Code → Download ZIP` 并解压，或 `git clone`），在解压目录里执行：

```bat
:: 预览将覆盖哪些文件（不写入）
python tools\apply_tiedan.py --dry-run

:: 实际应用：自动备份旧文件到 <安装目录>\backup-tiedan-<时间戳>\
python tools\apply_tiedan.py
```

没有系统 Python 时，用安装目录自带的 Python：

```bat
"%LOCALAPPDATA%\Jarvis\venv\Scripts\python.exe" tools\apply_tiedan.py
```

脚本行为：

- 只复制有差异的源码文件（`app/` `hud/` `jarvis/` `platform/` `tools/` `tests/` `models-bundle/` 与顶层声明文件），**不删除任何已有文件**；
- 覆盖前把旧文件备份到 `<安装目录>\backup-tiedan-<时间戳>\`，可随时还原；
- 在安装目录生成 `铁蛋系统.cmd`，双击即可启动（也可把桌面 `Jarvis` 快捷方式改名为「铁蛋系统」）。

### 第 3 步：启动并配置

1. 双击 `%LOCALAPPDATA%\Jarvis\铁蛋系统.cmd`（或桌面快捷方式）；
2. 首次进入修改版会自动创建 `~/.jarvis/config.json`（`C:\Users\<你>\.jarvis\config.json`）；
3. 打开「控制台 → 系统参数 / 大模型」填写大模型：
   - 云端：DeepSeek 等填入 `base_url` 与 `api_key`，模型如 `deepseek-chat`；
   - 本地 LM Studio：启动 LM Studio 的 Local Server（默认 `http://127.0.0.1:1234/v1`），模型选择已加载的本地模型；
4. 唤醒词默认「铁蛋」，语音说「铁蛋，查一下今天天气」「铁蛋，今天有什么新闻」验证。

### 验证是否安装成功

- 窗口标题与左上角显示「铁蛋系统」；
- 顶栏右侧按钮为「3D」「皮肤」等中文；
- 「控制台 → 关于与版权」显示原作者 shitoudaidi 与 GPL-3.0 声明；
- 语音唤醒词为「铁蛋」（不是 “Hey Jarvis”）。

## 方式二：源码安装（macOS / Linux / 开发调试）

需要 Python 3.10+（Windows 为 64 位）：

```bash
git clone https://github.com/renlong0591/GDDXX-Jarvis-Tiedan.git
cd GDDXX-Jarvis-Tiedan
python app/install.py     # 首次：建虚拟环境、装依赖、下载语音模型（约 1 GB）
python app/launch.py      # 启动；语音服务随窗口启动和退出
```

- 国内下载慢时，`app/install.py` 已优先使用国内镜像；
- Windows 可复用本机已装好的运行环境与模型（不必重复下载）：

```bat
set JARVIS_VOICE_MODELS=C:\Users\Administrator\AppData\Local\Jarvis\models
C:\Users\Administrator\AppData\Local\Jarvis\venv\Scripts\python.exe app\launch.py
```

## 常见问题

| 现象 | 原因与处理 |
|---|---|
| 双击安装器后界面是英文、喊 “Hey Jarvis” | 还没执行第 2 步，当前是上游原版；运行 `tools\apply_tiedan.py` 覆盖后重启 |
| `apply_tiedan.py` 提示「不像是 Jarvis 安装目录」 | 先运行安装器；或安装到了其他盘，用 `--to "D:\Jarvis"` 指定实际目录 |
| 覆盖时提示文件被占用 | 先完全退出铁蛋系统（托盘退出），再执行脚本 |
| 首次启动模型校验失败 / 反复下载 | 修改版 `app/models.json` 修正了上游部分模型校验值，重启即可按断点重新校验；网络差时多试几次 |
| HUD 黑屏或渲染崩溃 | Windows 下 `launch.py` 已自动加 WebView2 `--no-sandbox`；仍异常请更新系统 WebView2 运行时 |
| 唤醒词无效 | `~/.jarvis/config.json` 中 `wake_word` 需为「铁蛋」（或受支持近音），不支持带标点的长句 |
| 本地模型很慢 | 本地模型需支持 function calling，建议 7B 以上量化模型或改用 DeepSeek 云端模型 |
| 皮肤工坊 / 新闻 / 天气不可用 | 皮肤工坊需联网下载配色（不随仓库分发）；天气免 Key（Open-Meteo），高德为可选增强；新闻需联网访问公开 RSS |

## 卸载

Windows：设置 → 应用 → 卸载 Jarvis（或运行安装目录的 `unins000.exe`）。用户数据在 `C:\Users\<你>\.jarvis\`，如不再需要可手动删除（含配置、记忆、日程、缓存等）。

## 版权与许可

本仓库基于 [shitoudaidi/GDDXX-Jarvis](https://github.com/shitoudaidi/GDDXX-Jarvis) 2.0.4 修改，以 **GPL-3.0** 发布。修改记录见 [MODIFICATIONS.md](MODIFICATIONS.md)，第三方组件与模型许可见 [NOTICE.md](NOTICE.md)。
