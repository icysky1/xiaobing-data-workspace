@echo off
chcp 65001 >nul
REM 设置系统代理指向 mitmproxy（127.0.0.1:8080）
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings" /v ProxyEnable /t REG_DWORD /d 1 /f >nul
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings" /v ProxyServer /t REG_SZ /d "127.0.0.1:8080" /f >nul
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings" /v ProxyOverride /t REG_SZ /d "<local>" /f >nul
echo [OK] 系统代理已设为 127.0.0.1:8080
echo 注意：需重启微信（或重新打开小程序）后才生效
pause
