# -*- coding: utf-8 -*-
"""
BON 协议解码器（从游戏 app.dec.bin 的 BonDecoder 逆向）。

BON 类型：
  1=int32  2=int64  3=float32  4=float64  5=UTF字符串  6=bool
  7=byte数组  8=map  9=array  10=date  99=字符串表引用

帧处理：
  原始帧 XOR 0x39（游戏协议混淆）
  若前4字节 == 1836213824 (小端 '@frm') => 分片帧，第4-7字节是总长度，之后是分片数据
  否则直接 BON 编码
"""
import struct

XOR_KEY = 0x39
FRM_MAGIC = 1836213824  # '@frm' little-endian


class BonReader:
    def __init__(self, data):
        self.d = data
        self.i = 0
        self.str_arr = []

    def u8(self):
        v = self.d[self.i]; self.i += 1; return v

    def i32(self):
        v = struct.unpack_from('<i', self.d, self.i)[0]; self.i += 4; return v

    def i64(self):
        v = struct.unpack_from('<q', self.d, self.i)[0]; self.i += 8; return v

    def f32(self):
        v = struct.unpack_from('<f', self.d, self.i)[0]; self.i += 4; return v

    def f64(self):
        v = struct.unpack_from('<d', self.d, self.i)[0]; self.i += 8; return v

    def read7bit(self):
        result = 0; shift = 0
        while True:
            b = self.u8()
            result |= (b & 0x7f) << shift
            if not (b & 0x80):
                break
            shift += 7
        return result

    def read_utf(self):
        n = self.read7bit()
        raw = self.d[self.i:self.i+n]; self.i += n
        return raw.decode('utf-8', 'ignore')

    def decode(self):
        t = self.u8()
        if t == 1: return self.i32()
        if t == 2: return self.i64()
        if t == 3: return self.f32()
        if t == 4: return self.f64()
        if t == 5:
            s = self.read_utf(); self.str_arr.append(s); return s
        if t == 6: return self.u8() == 1
        if t == 7:
            n = self.read7bit(); v = self.d[self.i:self.i+n]; self.i += n; return v
        if t == 8:
            n = self.read7bit(); m = {}
            for _ in range(n):
                k = self.decode(); v = self.decode(); m[k] = v
            return m
        if t == 9:
            n = self.read7bit(); return [self.decode() for _ in range(n)]
        if t == 10: return self.i64()
        if t == 99:
            idx = self.read7bit()
            return self.str_arr[idx] if idx < len(self.str_arr) else None
        return None  # unknown type


def get_u32(b, off=0):
    return b[off] | b[off+1] << 8 | b[off+2] << 16 | b[off+3] << 24


def decode_frame(raw_bytes):
    """输入原始 WS 帧 bytes，返回解码后的对象列表（可能多帧合并）"""
    dec = bytes(x ^ XOR_KEY for x in raw_bytes)
    results = []
    # 分片帧头
    if len(dec) >= 8 and get_u32(dec, 0) == FRM_MAGIC:
        total = get_u32(dec, 4)
        payload = dec[8:]
        results.append(('frm', total, payload))
    else:
        results.append(('single', len(dec), dec))
    out = []
    for kind, total, payload in results:
        try:
            r = BonReader(payload)
            obj = r.decode()
            out.append(obj)
        except Exception as e:
            out.append({'__decode_error__': str(e), 'payload_head': payload[:40].hex()})
    return out


def main():
    import os, json, base64
    cap = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'captures')
    path = os.path.join(cap, 'WS_frames.jsonl')
    if not os.path.exists(path):
        print('无 WS_frames.jsonl'); return
    lines = [json.loads(l) for l in open(path, encoding='utf-8') if l.strip()]
    for i, rec in enumerate(lines):
        if '_b64' not in rec:
            print('帧%d 无 _b64（旧格式，需重抓）' % i); continue
        raw = base64.b64decode(rec['_b64'])
        objs = decode_frame(raw)
        print('\n=== 帧%d %s len=%d ===' % (i, rec.get('_dir'), len(raw)))
        for obj in objs:
            print(serialize(obj, depth=0))


def serialize(obj, depth=0, maxdepth=6):
    pad = '  ' * depth
    if depth > maxdepth:
        return pad + '...'
    if isinstance(obj, dict):
        lines = [pad + '{']
        for k, v in obj.items():
            lines.append(pad + '  %s: %s' % (k, serialize(v, depth+1, maxdepth).strip()))
        lines.append(pad + '}')
        return '\n'.join(lines)
    if isinstance(obj, list):
        if len(obj) > 30:
            return pad + '[%d items] %s' % (len(obj), serialize(obj[:3], depth+1, maxdepth).strip())
        return pad + '[' + ', '.join(serialize(x, depth+1, maxdepth).strip() for x in obj) + ']'
    if isinstance(obj, bytes):
        return pad + 'bytes[%d]=%s' % (len(obj), obj[:24].hex())
    return pad + repr(obj)


if __name__ == '__main__':
    main()
