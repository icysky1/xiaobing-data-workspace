@echo off
chcp 65001 >nul
REM ============================================================
REM  停止抓包并恢复系统代理（抓完必跑，否则游戏登不上）
REM  1) 关掉 mitmdump（窗口里 Ctrl+C，或此处按 PID 杀）
REM  2) ProxyEnable=0 / ProxyServer 恢复 127.0.0.1:10808
REM ============================================================
cd /d "%~dp0.."
python tools\proxy.py off
echo.
echo [OK] 代理已恢复。请再彻底重启一次微信，回到直连状态。
pause
