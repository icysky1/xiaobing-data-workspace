# -*- coding: utf-8 -*-
"""
解码游戏 WebSocket 帧（XOR 0x39 的二进制 RPC 协议）。

帧结构（XOR 后）：
  I A <payload>  —— 前2字节可能是魔数 'IA'
  内含 TLV: \x05\x03key<val> 等，可见 seq/ack/time/cmd/body 字段
"""
import os, json, re, sys

CAPTURE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "captures")
XOR_KEY = 0x39


def decode_frame(raw_text):
    """raw_text 是抓包脚本记录的 _text（utf-8 ignore 解码后的），需转回字节再 XOR"""
    # 注意：_text 用 utf-8 ignore 解码，可能丢字节。优先用原始 bytes。
    b = raw_text.encode("utf-8", "ignore")
    return bytes(x ^ XOR_KEY for x in b)


def show_strings(data, minlen=3):
    """提取可打印字符串"""
    out = []
    cur = b""
    for ch in data:
        if 32 <= ch < 127:
            cur += bytes([ch])
        else:
            if len(cur) >= minlen:
                out.append(cur.decode("ascii", "ignore"))
            cur = b""
    if len(cur) >= minlen:
        out.append(cur.decode("ascii", "ignore"))
    return out


def main():
    path = os.path.join(CAPTURE_DIR, "WS_frames.jsonl")
    if not os.path.exists(path):
        print("无 WS_frames.jsonl")
        return
    lines = [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]
    print("帧数:", len(lines))
    for i, rec in enumerate(lines):
        dec = decode_frame(rec.get("_text", ""))
        strs = show_strings(dec, 3)
        print("\n=== 帧%d %s %s len=%d ===" % (i, rec.get("_ts", "")[-12:], rec.get("_dir"), len(dec)))
        print("  字段串:", " | ".join(strs[:30]))
        # 找命令名
        cmds = [s for s in strs if re.match(r"^[A-Z][a-zA-Z]{3,}$", s)]
        print("  疑似命令:", cmds[:10])


if __name__ == "__main__":
    main()
