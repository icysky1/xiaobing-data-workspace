@echo off
chcp 65001 >nul
REM 恢复系统代理到抓包前状态（原 ProxyServer=127.0.0.1:10808, ProxyEnable=0）
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings" /v ProxyEnable /t REG_DWORD /d 0 /f >nul
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings" /v ProxyServer /t REG_SZ /d "127.0.0.1:10808" /f >nul
echo [OK] 系统代理已关闭并恢复原地址 127.0.0.1:10808
echo 注意：需重启微信后彻底生效
pause
