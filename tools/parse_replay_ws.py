# -*- coding: utf-8 -*-
"""
解析称王战回放 WebSocket 抓包（mitm_capture_replay.py 产出的 WS_frames.jsonl）。

★ 关键：协议解密算法（2026-12-07 从 app.dec.bin 逆向确认）
  不是固定 XOR 0x39！真实算法是游戏 JS 里的 xorDecode：
    key = (byte[2] bit6<<7)|(bit4<<6)|(bit2<<5)|(bit0<<4)
         |(byte[3] bit6<<3)|(bit4<<2)|(bit2<<1)|(bit0<<0)
    即取 byte[2]/byte[3] 的偶数位(6,4,2,0)拼成 8bit key
    对 byte[4:] 全部 XOR key，然后丢弃前 4 字节头
  帧头固定 byte[0]=0x70('p') byte[1]=0x78('x')，与 xorEncode 里的 n[0]=112,n[1]=120 吻合
  （之前误用 XOR 0x39 只能碰巧得到 'IA' 魔数，解不出 BON）

解密后是 BON 编码（BonReader.decode）：
  {seq, ack, time, resp, cmd, body:bytes}
  cmd == 'RespBattleReport' 时为回放数据
  body 再解一层 BON：
    - {battleView:{...}}  单场回放（每场一个 WS 帧，约 9-10KB）
    - {reports:[...]}      战况列表（多个帧 25KB）

battleView 结构：
  .attacker/.defender : .simple(power/powerMax/nickname) .lineup(号位->heroId)
                        .gatherPercent .allPower
  .detail :
    .attackFlow/.defenseFlow :
      .power          初始战力（非三排和）
      .preparePower[18] 每号位 {force,iQ} 进场武力/智力
      .finalPower[3]   ★ 三排最终战力 [前,中,后]
      .gatherPower    ★ 助战加成（加在总战力上，不计入三排和）
      .skillPower{回合:[{skillId,targetsNew}]}  英雄技能逐回合增量
      .eraSkillPower{...} 军师/时代技
      .schemePower{...}   锦囊
    .success  攻方是否获胜
    .mvp

用法：
  python tools/parse_replay_ws.py [WS_frames.jsonl] [-o replay_battles.json]
"""
import os, sys, json, base64

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from bon_decode import BonReader


def xor_decode(t):
    """游戏 xorDecode：从 byte[2]/byte[3] 偶数位提取 key，XOR byte[4:]，去 4 字节头"""
    b2, b3 = t[2], t[3]
    key = (((b2 >> 6) & 1) << 7) | (((b2 >> 4) & 1) << 6) | \
          (((b2 >> 2) & 1) << 5) | ((b2 & 1) << 4) | \
          (((b3 >> 6) & 1) << 3) | (((b3 >> 4) & 1) << 2) | \
          (((b3 >> 2) & 1) << 1) | (b3 & 1)
    out = bytearray(t)
    for n in range(len(out) - 1, 3, -1):
        out[n] ^= key
    return bytes(out[4:])


def to_jsonable(o):
    if isinstance(o, dict):
        return {str(k): to_jsonable(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [to_jsonable(v) for v in o]
    if isinstance(o, bytes):
        return {'__bytes__': len(o)}
    if isinstance(o, float):
        return round(o, 4)
    return o


def flow_of(f):
    if not isinstance(f, dict):
        return {}
    return {k: f.get(k) for k in
            ['power', 'finalPower', 'gatherPower', 'preparePower',
             'skillPower', 'eraSkillPower', 'schemePower',
             'schemeAddition', 'grainRate']}


def parse(path):
    lines = [json.loads(l) for l in open(path, encoding='utf-8') if l.strip()]
    results = []
    for idx, r in enumerate(lines):
        raw = bytearray(base64.b64decode(r['_b64']))
        if len(raw) < 8:
            continue
        try:
            obj = BonReader(xor_decode(raw)).decode()
        except Exception:
            continue
        if not isinstance(obj, dict) or obj.get('cmd') != 'RespBattleReport':
            continue
        try:
            inner = BonReader(obj['body']).decode()
        except Exception:
            continue
        if not isinstance(inner, dict) or 'battleView' not in inner:
            continue
        bv = inner['battleView']
        d = bv.get('detail') or {}
        af = d.get('attackFlow') or {}
        df = d.get('defenseFlow') or {}

        def side(s):
            x = s.get('simple') or {}
            return {'nickname': x.get('nickname'), 'power': x.get('power'),
                    'powerMax': x.get('powerMax'), 'allPower': s.get('allPower'),
                    'lineup': s.get('lineup'),
                    'gatherPercent': s.get('gatherPercent')}

        results.append({
            '_frame': idx, '_time': r.get('_ts'), '_seq': obj.get('seq'),
            'reportId': bv.get('reportId'), 'townId': bv.get('townId'),
            'slotId': bv.get('slotId'),
            'success': d.get('success'), 'mvp': d.get('mvp'),
            'attacker': side(bv.get('attacker') or {}),
            'defender': side(bv.get('defender') or {}),
            'attackFlow': flow_of(af), 'defenseFlow': flow_of(df),
        })
    return results


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'captures', 'WS_frames.jsonl')
    out = os.path.join(HERE, 'captures', 'replay_battles.json')
    if '-o' in sys.argv:
        out = sys.argv[sys.argv.index('-o') + 1]
    results = parse(path)
    json.dump(to_jsonable(results), open(out, 'w', encoding='utf-8'),
              ensure_ascii=False, indent=2)
    print('解析 %d 场回放 -> %s' % (len(results), out))
    for r in results:
        af, df = r['attackFlow'], r['defenseFlow']
        fp_a, fp_d = af.get('finalPower'), df.get('finalPower')
        if not fp_a or not fp_d:
            continue
        sa, sd = sum(fp_a), sum(fp_d)
        ok = (sa > sd) == r['success']
        print('frame%-4d %s 三排和 攻%.1f 守%.1f 差%.1f %s %s' % (
            r['_frame'], r['_time'][11:19], sa, sd, sa - sd,
            '攻胜' if r['success'] else '攻负', '✓' if ok else '✗判定不符'))


if __name__ == '__main__':
    main()
