#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""微信 4.x 小程序包解密 + 解包（修正版）
用法: python tools/unpack_wxapkg.py <pkg.wxapkg> <appid> <outdir>
"""
import hashlib
import os
import struct
import sys

from Crypto.Cipher import AES

MAGIC = b"V1MMWX"
IV = b"the iv: 16 bytes"
AES_LEN = 1024


def decrypt_raw(path, appid):
    data = open(path, "rb").read()
    assert data[:6] == MAGIC, "不是 V1MMWX 格式: " + repr(data[:8])
    key = hashlib.pbkdf2_hmac("sha1", appid.encode(), b"saltiest", 1000, 32)
    first = AES.new(key, AES.MODE_CBC, IV).decrypt(data[6:6 + AES_LEN])
    return first, data[6 + AES_LEN:]


def try_parse(blob):
    """返回 (base, files) 或抛异常。兼容索引从 13 / 17 开始。"""
    if blob[0] != 0xBE:
        raise ValueError("bad header 0x%02x" % blob[0])
    info1, idx_len, body_len = struct.unpack(">III", blob[1:13])
    last = None
    for start in (13, 17):
        try:
            cnt = struct.unpack(">I", blob[start:start + 4])[0]
            if cnt <= 0 or cnt > 200000:
                raise ValueError("bad count %d" % cnt)
            files, p = [], start + 4
            for _ in range(cnt):
                nlen = struct.unpack(">I", blob[p:p + 4])[0]
                p += 4
                name = blob[p:p + nlen].decode("utf-8")
                p += nlen
                off, size = struct.unpack(">II", blob[p:p + 8])
                p += 8
                files.append((name, off, size))
            if p != start + idx_len:
                raise ValueError("idx mismatch %d != %d" % (p, start + idx_len))
            return start + idx_len, files
        except Exception as e:
            last = e
    raise last


def find_key(first, rest, appid):
    cands = []
    if len(appid) >= 2:
        cands.append(ord(appid[-2]))
    cands.append(0x66)
    seg = rest[:30000]
    scored = []
    for c in range(256):
        score = sum(1 for b in seg if 32 <= (b ^ c) < 127 or (b ^ c) in (9, 10, 13))
        scored.append((score, c))
    scored.sort(reverse=True)
    cands += [c for _, c in scored[:5]]
    for c in dict.fromkeys(cands):
        blob = first + bytes(b ^ c for b in rest)
        try:
            try_parse(blob)
            return c
        except Exception:
            continue
    raise RuntimeError("找不到可解析的 XOR key，候选=%s" % list(dict.fromkeys(cands)))


def main():
    pkg, appid, outdir = sys.argv[1], sys.argv[2], sys.argv[3]
    first, rest = decrypt_raw(pkg, appid)
    key = find_key(first, rest, appid)
    blob = first + bytes(b ^ key for b in rest)
    base, files = try_parse(blob)
    for name, off, size in files:
        rel = name.lstrip("/").replace("\\", "/")
        dst = os.path.join(outdir, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        with open(dst, "wb") as f:
            f.write(blob[base + off: base + off + size])
    print("ok xor_key=0x%02x files=%d base=%d -> %s" % (key, len(files), base, outdir))


if __name__ == "__main__":
    main()
