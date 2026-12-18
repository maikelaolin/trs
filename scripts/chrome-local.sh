#!/usr/bin/env bash
# 统一启动本项目用的无头 Chrome：用户数据、崩溃转储、临时文件全在 E 盘。
# 用法：bash scripts/chrome-local.sh <profile名>   （默认 default）
# 需要后台常驻时由调用方加 run_in_background。

source /e/codex/chuanqi/env.sh

NAME="${1:-default}"
PROFILE="E:/codex/chuanqi/.local/chrome-profiles/$NAME"
mkdir -p "$PROFILE"

"/c/Program Files/Google/Chrome/Application/chrome.exe" \
  --headless=new --disable-gpu --no-sandbox --hide-scrollbars \
  --disable-extensions --no-first-run --no-default-browser-check \
  --disable-background-networking --disable-component-update \
  --remote-debugging-port=9223 --remote-allow-origins='*' \
  --user-data-dir="$PROFILE" \
  --crash-dumps-dir="E:/codex/chuanqi/.local/chrome-crash" \
  about:blank
