# -*- coding: utf-8 -*-
"""
从配置生成 xiaobing-data/data/petLevel.js（神兽等级成长表，只保留 addAttribute）。

用法：python tools/gen-pet-level-data.js   ── 实际是 python 脚本，文件名沿用 .js 有点怪，见下
真正用法：python tools/gen_pet_level_data.py

来源：data/configs/config-1130.decoded.json → petLevel[lv].addAttribute[9 档品质]
口径（2026-12-11 定案）：神兽自身基础 = 图鉴 fp/sp 最大值 × (1 + addAttribute[品质档]/1000)
校验：琴虫 lv39 SS(档5) add=3162 → 倍率 4.162，实测进场 45.782/133.184 完全吻合。
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = os.path.join(ROOT, 'data', 'configs', 'config-1130.decoded.json')
OUT = os.path.join(ROOT, 'xiaobing-data', 'data', 'petLevel.js')


def main():
    cfg = json.load(open(CFG, encoding='utf-8'))
    pl = cfg['petLevel']
    lvmax = max(int(k) for k in pl)
    rows = [None] * (lvmax + 1)
    for k, v in pl.items():
        rows[int(k)] = v['addAttribute']
    lines = [
        '// 神兽等级成长表（自动生成，勿手改）：petLevel.js',
        '// 生成脚本 tools/gen_pet_level_data.py，源 data/configs/config-1130.decoded.json',
        '// 口径：神兽自身基础 = 图鉴 fp/sp 最大值 × (1 + addAttribute[品质档]/1000)',
        '// 品质档索引：D0 C1 B2 A3 S4 SS5 SSS6 SSSS7 U8',
        '// 索引 = 等级（1..%d），第 0 项为 null' % lvmax,
        'module.exports = [',
        '  null, // 索引 0 占位（等级从 1 开始）',
    ]
    for i in range(1, lvmax + 1):
        a = rows[i]
        lines.append('  null,' if a is None else '  [%s],' % ','.join(str(x) for x in a))
    lines.append(']')
    lines.append('')
    open(OUT, 'w', encoding='utf-8').write('\n'.join(lines))
    print('written %s (%d levels)' % (OUT, lvmax))


if __name__ == '__main__':
    main()
