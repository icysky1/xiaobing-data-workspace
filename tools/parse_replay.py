# -*- coding: utf-8 -*-
"""
解析 mitmproxy 抓到的回放响应 JSON，输出可读的战力演变报告。

用法：
  python tools/parse_replay.py                    # 解析 captures/ 里最新的 REPLAY_*.json
  python tools/parse_replay.py <某个json文件>      # 指定文件
  python tools/parse_replay.py --tree             # 只打印字段树（结构未知时先看这个）

输出：stdout 报告 + tools/captures/replay_report.md
"""
import os
import sys
import json
import glob

HERE = os.path.dirname(os.path.abspath(__file__))
CAPTURE_DIR = os.path.join(HERE, "captures")


def find_json():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if args:
        return args[0]
    # 抓包脚本文件名格式：时间戳_REPLAY_host.json（REPLAY 在中间）
    files = sorted(glob.glob(os.path.join(CAPTURE_DIR, "*REPLAY_*.json")),
                   key=os.path.getmtime, reverse=True)
    if not files:
        print("❌ 没找到 *REPLAY_*.json。先抓包：双击 tools/start_capture.bat")
        sys.exit(1)
    return files[0]


def load(path):
    raw = open(path, "r", encoding="utf-8").read()
    obj = json.loads(raw)
    # 抓包脚本包了一层 {_meta, data}
    if isinstance(obj, dict) and "data" in obj and "_meta" in obj:
        return obj["data"], obj["_meta"]
    return obj, {}


def tree(node, prefix="", depth=0, maxdepth=8):
    """打印字段树，帮用户/我看清 JSON 结构"""
    lines = []
    if depth > maxdepth:
        return lines
    if isinstance(node, dict):
        for k, v in node.items():
            t = type(v).__name__
            extra = ""
            if isinstance(v, list):
                extra = "[%d]" % len(v)
            elif isinstance(v, dict):
                extra = "{%d}" % len(v)
            elif isinstance(v, (str, int, float, bool)):
                s = str(v).replace("\n", " ")
                extra = " = " + (s[:40] + "…" if len(s) > 40 else s)
            lines.append("%s%s: %s%s" % (prefix, k, t, extra))
            if isinstance(v, (dict, list)):
                lines += tree(v, prefix + "  ", depth + 1, maxdepth)
    elif isinstance(node, list) and node:
        lines.append("%s[0]:" % prefix.rstrip())
        lines += tree(node[0], prefix + "  ", depth + 1, maxdepth)
    return lines


def walk_find(node, key, path=""):
    """递归找所有名为 key 的字段，返回 [(path, value)]"""
    out = []
    if isinstance(node, dict):
        for k, v in node.items():
            p = path + "." + k if path else k
            if k == key:
                out.append((p, v))
            out += walk_find(v, key, p)
    elif isinstance(node, list):
        for i, v in enumerate(node):
            out += walk_find(v, key, path + "[%d]" % i)
    return out


def fmt_power(v):
    if isinstance(v, bool):
        return str(v)
    if isinstance(v, float) and abs(v) < 1:
        return str(round(v, 4))  # 兵粮率等小数阈值保留
    if isinstance(v, (int, float)):
        return str(round(v))
    if isinstance(v, list):
        return "[" + ", ".join(fmt_power(x) for x in v) + "]"
    if isinstance(v, dict):
        # 可能是 {force, iQ}
        f = v.get("force", v.get("f", ""))
        q = v.get("iQ", v.get("iq", v.get("q", "")))
        if f != "" or q != "":
            return "武%s/智%s" % (fmt_power(f), fmt_power(q))
    return str(v)[:60]


def analyze(data, meta):
    lines = []
    lines.append("# 称王战回放 · 战力演变报告")
    lines.append("")
    lines.append("- 抓包时间: %s" % meta.get("_captured_at", "?"))
    lines.append("- 接口: %s" % meta.get("_url", "?"))
    lines.append("")

    # 找关键字段
    keys = ["power", "preparePower", "resetPower", "skillBook", "skillPower",
            "eraSkillPower", "schemePower", "schemeAddition", "finalPower",
            "gatherPower", "grainRate", "attackFlow", "defenseFlow",
            "attackLineUp", "enemyLineUp", "attacker", "defender", "detail"]
    found = {}
    for k in keys:
        hits = walk_find(data, k)
        if hits:
            found[k] = hits

    lines.append("## 字段命中")
    for k in keys:
        n = len(found.get(k, []))
        lines.append("- `%s`: %d 处" % (k, n))
    lines.append("")

    # 战力演变（攻守双方的 flow）
    for side, flowkey in [("我军(攻)", "attackFlow"), ("敌军(守)", "defenseFlow")]:
        lines.append("## %s 战力演变" % side)
        flows = found.get(flowkey, [])
        if not flows:
            lines.append("- 未找到 `%s`（可能字段名不同，试 --tree 看结构）" % flowkey)
            continue
        flow = flows[0][1]  # 取第一个
        if not isinstance(flow, dict):
            lines.append("- `%s` 类型异常: %s" % (flowkey, type(flow).__name__))
            continue
        for fld in ["power", "gatherPower", "grainRate", "finalPower"]:
            if fld in flow:
                lines.append("- **%s**: %s" % (fld, fmt_power(flow[fld])))
        # 各技能流 Map
        for fld in ["preparePower", "resetPower", "skillBook", "skillPower",
                    "eraSkillPower", "schemePower"]:
            if fld in flow:
                v = flow[fld]
                if isinstance(v, dict):
                    lines.append("- **%s** (%d 回合):" % (fld, len(v)))
                    for rk in sorted(v.keys(), key=lambda x: int(x) if str(x).lstrip("-").isdigit() else 0):
                        lines.append("  - 回合%s: %s" % (rk, fmt_power(v[rk])[:200]))
                elif isinstance(v, list):
                    lines.append("- **%s** (%d 项): %s" % (fld, len(v), fmt_power(v)[:200]))
                else:
                    lines.append("- **%s**: %s" % (fld, fmt_power(v)))
        lines.append("")

    # 阵容
    lines.append("## 双方阵容")
    for k in ["attackLineUp", "enemyLineUp", "attacker", "defender"]:
        hits = found.get(k, [])
        if hits:
            lines.append("- `%s`: %s" % (hits[0][0], fmt_power(hits[0][1])[:300]))
    lines.append("")

    # 原始字段树（精简）
    lines.append("## 字段树（前 120 行）")
    lines += tree(data, maxdepth=6)[:120]

    return "\n".join(lines)


def main():
    path = find_json()
    data, meta = load(path)
    print("📂 解析: %s" % path)
    if "--tree" in sys.argv:
        print("\n".join(tree(data, maxdepth=10)))
        return
    report = analyze(data, meta)
    print(report)
    out = os.path.join(CAPTURE_DIR, "replay_report.md")
    open(out, "w", encoding="utf-8").write(report)
    print("\n✅ 报告已存: %s" % out)


if __name__ == "__main__":
    main()
