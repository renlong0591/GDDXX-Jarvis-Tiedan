#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把「铁蛋系统」修改版源码覆盖到已安装好的 GDDXX-Jarvis 2.0.4 目录。

适用场景（Windows，推荐）：
  1. 先运行安装器 `Tiedan-2.0.4.exe`（原名 铁蛋系统Tiedan-2.0.4.exe，上游 2.0.4 官方安装器），
     完成 Python 运行时、依赖与语音模型的安装（首次打开会下载约 1 GB 模型）；
  2. 再执行本脚本，用本仓库的修改版源码覆盖安装目录里的原版源码。

用法：
    python tools/apply_tiedan.py --dry-run     # 只预览将覆盖哪些文件，不写入
    python tools/apply_tiedan.py               # 实际应用（自动备份旧文件）
    python tools/apply_tiedan.py --to "D:\\Jarvis"   # 指定安装目录

安全说明：
  - 只写入源码文件，不删除任何已有文件；
  - 覆盖前把被替换的旧文件备份到 <安装目录>/backup-tiedan-<时间戳>/；
  - 若目标目录不像 Jarvis 安装目录（缺 app/launch.py 或 jarvis/），直接退出。
"""
from __future__ import annotations

import argparse
import filecmp
import os
import shutil
import sys
import time
from pathlib import Path

# 需要同步到安装目录的内容（相对仓库根）
SYNC_DIRS = ["app", "hud", "jarvis", "platform", "tools", "tests", "models-bundle"]
SYNC_FILES = [
    "VERSION",
    "LICENSE",
    "NOTICE.md",
    "requirements.txt",
    "README.md",
    "MODIFICATIONS.md",
    "INSTALL.md",
]

# 不参与同步的文件/目录名
SKIP_NAMES = {".git", "__pycache__", ".DS_Store", "Thumbs.db"}


def skip(rel: Path) -> bool:
    for part in rel.parts:
        if part in SKIP_NAMES or part.startswith(".bak-"):
            return True
    name = rel.name
    return name.endswith((".pyc", ".pyo", ".bak")) or ".bak-" in name


def default_target() -> Path | None:
    if sys.platform.startswith("win"):
        base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        return Path(base) / "Jarvis"
    return None


def looks_like_install(p: Path) -> bool:
    return (p / "app" / "launch.py").is_file() and (p / "jarvis").is_dir()


def iter_sources(repo: Path):
    for d in SYNC_DIRS:
        root = repo / d
        if not root.is_dir():
            continue
        for f in sorted(root.rglob("*")):
            if f.is_file():
                rel = f.relative_to(repo)
                if not skip(rel):
                    yield rel, f
    for name in SYNC_FILES:
        f = repo / name
        if f.is_file():
            yield Path(name), f


def main() -> int:
    ap = argparse.ArgumentParser(description="把铁蛋系统修改版源码覆盖到已安装的 GDDXX-Jarvis 目录")
    ap.add_argument("--src", default=str(Path(__file__).resolve().parent.parent), help="本仓库根目录（默认自动识别）")
    ap.add_argument("--to", default=None, help="Jarvis 安装目录（Windows 默认 %%LOCALAPPDATA%%\\Jarvis）")
    ap.add_argument("--dry-run", action="store_true", help="只预览，不写入")
    args = ap.parse_args()

    repo = Path(args.src).resolve()
    if not looks_like_install(repo):
        print(f"错误：仓库目录不完整：{repo}", file=sys.stderr)
        return 2

    target = Path(args.to).expanduser() if args.to else default_target()
    if target is None:
        print("错误：请用 --to 指定 Jarvis 安装目录（例如 /Applications/Jarvis.app/Contents/Resources/app）", file=sys.stderr)
        return 2
    target = target.resolve()
    if not looks_like_install(target):
        print(f"错误：{target} 不像是 Jarvis 安装目录（缺少 app/launch.py 或 jarvis/）。", file=sys.stderr)
        print("请先运行安装器 `Tiedan-2.0.4.exe` 完成安装，或用 --to 指定正确目录。", file=sys.stderr)
        return 2
    if target == repo:
        print("目标目录与仓库目录相同，无需同步。")
        return 0

    # 收集差异
    to_copy: list[tuple[Path, Path]] = []
    total = 0
    for rel, src in iter_sources(repo):
        total += 1
        dst = target / rel
        if not dst.is_file():
            to_copy.append((rel, src))  # 新增文件
        elif not filecmp.cmp(src, dst, shallow=True):
            to_copy.append((rel, src))  # 内容不同

    print(f"仓库：{repo}")
    print(f"目标：{target}")
    print(f"检查 {total} 个文件，需更新 {len(to_copy)} 个。")
    for rel, _ in to_copy[:40]:
        print(f"  {'新增' if not (target / rel).exists() else '覆盖'} {rel}")
    if len(to_copy) > 40:
        print(f"  ... 以及另外 {len(to_copy) - 40} 个文件")

    if not to_copy:
        print("安装目录已与修改版一致，无需操作。")
        return 0
    if args.dry_run:
        print("（dry-run：未写入任何文件）")
        return 0

    stamp = time.strftime("%Y%m%d-%H%M%S")
    backup = target / f"backup-tiedan-{stamp}"
    copied = backed = 0
    for rel, src in to_copy:
        dst = target / rel
        if dst.is_file():
            b = backup / rel
            b.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(dst, b)
            backed += 1
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        copied += 1

    print(f"已覆盖 {copied} 个文件（其中旧文件备份 {backed} 个到 {backup}）。")

    # Windows：生成一个启动脚本，便于不依赖原快捷方式直接启动铁蛋系统
    if sys.platform.startswith("win"):
        pyw = target / "python" / "pythonw.exe"
        if not pyw.is_file():
            pyw = target / "venv" / "Scripts" / "pythonw.exe"
        if pyw.is_file():
            cmd = target / "铁蛋系统.cmd"
            content = f'@echo off\r\nstart "" "{pyw}" "{target / "app" / "launch.py"}"\r\n'
            cmd.write_text(content, encoding="gbk", errors="ignore")
            print(f"已生成启动脚本：{cmd}")

    print("完成。请重新打开铁蛋系统（若正在运行请先完全退出）。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
