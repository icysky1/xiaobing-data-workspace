@echo off
chcp 65001 >nul
REM ============================================================
REM  一键启动 mitmproxy 抓包（称王战回放）
REM  监听 127.0.0.1:8080，命中战斗数据自动落盘到 tools/captures/
REM  用法：双击本文件；抓完后在窗口按 Ctrl+C 停止
REM ============================================================
cd /d "%~dp0.."
set PY=C:\Users\Administrator\.workbuddy\binaries\python\versions\3.13.12\Scripts\mitmdump.exe
echo ============================================================
echo  mitmproxy 抓包启动中... 监听 127.0.0.1:8080
echo  数据落盘: %cd%\tools\captures\
echo  停止: 在本窗口按 Ctrl+C
echo ============================================================
"%PY%" -s tools\mitm_capture_replay.py --listen-host 127.0.0.1 --listen-port 8080 --set flow_detail=0
pause
