# 安装说明 · 铁蛋系统（Tiedan）2.0.4 修改版

> 本文档说明如何在本机安装与使用「铁蛋系统」。
> 上游原项目：[shitoudaidi/GDDXX-Jarvis](https://github.com/shitoudaidi/GDDXX-Jarvis)（GPL-3.0），版权与来源见 [README](README.md)、[NOTICE.md](NOTICE.md)。

## 系统要求

| 项目 | 要求 |
|---|---|
| 系统 | Windows 10 / 11 64 位（macOS 12+ 可用下方「源码安装」） |
| 磁盘 | 安装包 ~32 MB + 运行环境与模型 ~2.5 GB |
| 网络 | 首次启动需联网（PyPI 国内镜像、语音模型镜像）；使用 DeepSeek 等云端大模型需网络，使用 LM Studio 本地模型可离线 |
| 大模型（BRAIN） | 支持工具调用（function calling）：DeepSeek `deepseek-chat`、通义 `qwen-plus`、智谱 `glm-4-flash`，或本地 LM Studio / Ollama（OpenAI 兼容接口） |

## Windows 一键安装（推荐）

Release 附件 `Tiedan-Setup-2.0.4.exe`（31.7 MB）是**修改版专用安装包**：内置修改版全部源码（`app/` `hud/` `jarvis/` `models-bundle/` 等）与 Python 3.12.7 运行时，安装完成即是「铁蛋系统」，无需再覆盖任何文件。

- 大小：31,715,991 字节
- SHA-256：`E63EB92D9F21E2A1EEB2B865BFD5217979F99F087630AAB8D8152CB366077A0E`

### 步骤

1. 从 [Releases](../../releases/latest) 下载 `Tiedan-Setup-2.0.4.exe`；
2. 双击运行（不需要管理员权限），安装到 `%LOCALAPPDATA%\Jarvis`（即 `C:\Users\<你>\AppData\Local\Jarvis`）；向导里可勾选「创建桌面快捷方式」；
3. 安装完成后勾选「立即启动铁蛋系统」（或双击桌面「铁蛋系统」图标）；
4. 首次启动会自动在浏览器打开安装进度页：创建 `venv`、安装依赖、下载约 1 GB 语音模型（国内镜像优先），只需一次，完成后自动进入主界面；
5. 进入后打开「控制台 → 系统参数 / 大模型」配置大模型：
   - 云端：DeepSeek 等填入 `base_url` 与 `api_key`，模型如 `deepseek-chat`；
   - 本地 LM Studio：启动 LM Studio 的 Local Server（默认 `http://127.0.0.1:1234/v1`），模型选择已加载的本地模型；
6. 唤醒词为「铁蛋」，可语音说「铁蛋，查一下今天天气」「铁蛋，今天有什么新闻」验证。

### 安装包说明

- 安装目录、产品标识（AppId）与上游一致：**已装过原版 Jarvis 的机器会直接原地升级为铁蛋系统**，不产生两个程序；
- 安装包内置：修改版全部源码、`python\`（Python 3.12.7 嵌入式运行时）、`tiedan.ico`（铁蛋系统图标）、`LICENSE` `NOTICE.md` `README.md` `MODIFICATIONS.md` `INSTALL.md`；
- 安装包**不包含**：`venv` 依赖、`models` 语音模型（首次启动自动下载到安装目录，与上游机制一致）；
- 用户数据在 `C:\Users\<你>\.jarvis\`（配置、记忆、日程、缓存、皮肤），安装/升级/卸载都不会删除。

### 验证安装成功

- 安装向导标题与桌面图标为「铁蛋系统」；
- 窗口标题与左上角显示「铁蛋系统」，顶栏按钮为「3D」「皮肤」等中文；
- 唤醒词为「铁蛋」（不是 “Hey Jarvis”）；
- 「控制台 → 关于与版权」显示原作者 shitoudaidi 与 GPL-3.0 声明。

## 备选：只拿到上游原版安装器时

如果你的 `Tiedan-Setup-2.0.4.exe` 不可用，或手上只有上游原版 `Jarvis-Setup-2.0.4.exe`（文件名可能是 `铁蛋系统Tiedan-2.0.4.exe`，但内部是原版 `Jarvis 2.0.4`，装出来是原版界面），可以两步安装：

1. 先运行原版安装器完成安装并等首次模型下载完成，**完全退出**程序；
2. 在本仓库目录执行：

```bat
:: 预览将覆盖哪些文件（不写入）
python tools\apply_tiedan.py --dry-run

:: 实际应用：只覆盖有差异的源码，旧文件自动备份到 <安装目录>\backup-tiedan-<时间戳>\
python tools\apply_tiedan.py
```

没有系统 Python 时用安装目录自带 Python：

```bat
"%LOCALAPPDATA%\Jarvis\venv\Scripts\python.exe" tools\apply_tiedan.py
```

脚本只写入源码文件、不删除任何已有文件，并会生成 `铁蛋系统.cmd` 启动脚本。覆盖后重启即得到与一键安装包相同的铁蛋系统。

## 源码安装（macOS / Linux / 开发调试）

需要 Python 3.10+（Windows 为 64 位）：

```bash
git clone https://github.com/renlong0591/GDDXX-Jarvis-Tiedan.git
cd GDDXX-Jarvis-Tiedan
python app/install.py     # 首次：建虚拟环境、装依赖、下载语音模型（约 1 GB）
python app/launch.py      # 启动；语音服务随窗口启动和退出
```

- `app/install.py` 已优先使用国内镜像；
- Windows 可复用本机已装好的运行环境与模型（不必重复下载）：

```bat
set JARVIS_VOICE_MODELS=C:\Users\Administrator\AppData\Local\Jarvis\models
C:\Users\Administrator\AppData\Local\Jarvis\venv\Scripts\python.exe app\launch.py
```

## 重新构建 Windows 安装包（开发者）

需要 Inno Setup 6.3+（实测 Inno Setup 7.1.1）：

```powershell
scoop install extras/inno-setup      # 或 winget install JRSoftware.InnoSetup
powershell -ExecutionPolicy Bypass -File platform\win\build_tiedan.ps1
# 产物：dist\Tiedan-Setup-2.0.4.exe
```

脚本会复制修改版源码、下载 `python-build-standalone` 运行时与简体中文语言包，再调用 `platform\win\tiedan.iss` 编译（`jarvis.iss` 为上游原脚本，保留未动）。

## 常见问题

| 现象 | 原因与处理 |
|---|---|
| 界面是英文、喊 “Hey Jarvis” | 装的是上游原版安装器；请改用一键安装包，或执行 `tools\apply_tiedan.py` 覆盖后重启 |
| 首次启动后一直停在安装进度页 | 需要联网下载依赖与约 1 GB 模型；看进度页提示与安装目录 `install.log`，网络差可重开程序断点续传 |
| `apply_tiedan.py` 提示「不像是 Jarvis 安装目录」 | 先运行安装器；或安装到了其他盘，用 `--to "D:\Jarvis"` 指定实际目录 |
| 覆盖时提示文件被占用 | 先完全退出铁蛋系统（托盘退出），再执行脚本 |
| HUD 黑屏或渲染崩溃 | Windows 下 `launch.py` 已自动加 WebView2 `--no-sandbox`；仍异常请更新系统 WebView2 运行时 |
| 唤醒词无效 | `~/.jarvis/config.json` 中 `wake_word` 需为「铁蛋」（或受支持近音），不支持带标点的长句 |
| 本地模型很慢 | 本地模型需支持 function calling，建议 7B 以上量化模型或改用 DeepSeek 云端模型 |
| 皮肤工坊 / 新闻 / 天气不可用 | 皮肤工坊需联网下载配色（不随仓库分发）；天气免 Key（Open-Meteo），高德为可选增强；新闻需联网访问公开 RSS |

## 卸载

Windows：设置 → 应用 → 卸载「铁蛋系统」（或运行安装目录的 `unins000.exe`）。卸载会清理安装目录中的程序、`venv`、`models`；用户数据在 `C:\Users\<你>\.jarvis\`，如不再需要可手动删除。

## 版权与许可

本仓库基于 [shitoudaidi/GDDXX-Jarvis](https://github.com/shitoudaidi/GDDXX-Jarvis) 2.0.4 修改，以 **GPL-3.0** 发布。修改记录见 [MODIFICATIONS.md](MODIFICATIONS.md)，第三方组件与模型许可见 [NOTICE.md](NOTICE.md)。
