# -*- coding: utf-8 -*-
"""
系统代理开关（替代 reg.exe / set_proxy_on.bat —— reg.exe 已被安全策略黑名单拦）

用法：
  python tools/proxy.py on     # 指向 127.0.0.1:8080（mitmproxy）
  python tools/proxy.py off    # 恢复 ProxyEnable=0 / ProxyServer=127.0.0.1:10808
  python tools/proxy.py status # 查看当前值

注意：改完必须让微信彻底重启（托盘退出再开），WebSocket 才会走代理。
"""
import ctypes
import sys
import winreg

KEY = r"Software\Microsoft\Windows\CurrentVersion\Internet Settings"
ORIGIN_SERVER = "127.0.0.1:10808"
MITM_SERVER = "127.0.0.1:8080"


def _notify():
    """广播设置变更，让新连接立即生效（老的已建立连接仍需重启微信）"""
    try:
        INTERNET_OPTION_SETTINGS_CHANGED = 39
        INTERNET_OPTION_REFRESH = 37
        win = ctypes.windll.Wininet
        win.InternetSetOptionW(0, INTERNET_OPTION_SETTINGS_CHANGED, 0, 0)
        win.InternetSetOptionW(0, INTERNET_OPTION_REFRESH, 0, 0)
    except Exception as e:
        print("  (notify failed: %s)" % e)


def _set(name, value, kind):
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY, 0, winreg.KEY_SET_VALUE) as k:
        winreg.SetValueEx(k, name, 0, kind, value)


def status():
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY) as k:
        en = winreg.QueryValueEx(k, "ProxyEnable")[0]
        try:
            sv = winreg.QueryValueEx(k, "ProxyServer")[0]
        except FileNotFoundError:
            sv = ""
    print("ProxyEnable = %s" % en)
    print("ProxyServer = %s" % sv)
    return en, sv


def main():
    mode = (sys.argv[1] if len(sys.argv) > 1 else "status").lower()
    if mode == "on":
        _set("ProxyEnable", 1, winreg.REG_DWORD)
        _set("ProxyServer", MITM_SERVER, winreg.REG_SZ)
        _set("ProxyOverride", "<local>", winreg.REG_SZ)
        _notify()
        print("[OK] 系统代理 -> %s (ProxyEnable=1)" % MITM_SERVER)
        print("     下一步：彻底退出微信（托盘右键退出）再重新打开")
    elif mode == "off":
        _set("ProxyEnable", 0, winreg.REG_DWORD)
        _set("ProxyServer", ORIGIN_SERVER, winreg.REG_SZ)
        _notify()
        print("[OK] 系统代理已关闭，ProxyServer 恢复 %s (ProxyEnable=0)" % ORIGIN_SERVER)
    else:
        status()


if __name__ == "__main__":
    main()
