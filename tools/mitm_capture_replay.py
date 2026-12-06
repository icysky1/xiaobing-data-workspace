# -*- coding: utf-8 -*-
"""
mitmproxy addon：抓取「称王战回放」数据（HTTP + WebSocket 全量）。

发现：游戏战斗走 WebSocket（server=https://trading.bkxgame.com），
      且 getBattleReport 可能走 HTTP。故两条都抓。

设计：全量记录所有请求/响应到 traffic.log（含请求体），
      WebSocket 帧单独落盘到 WS_*.jsonl，命中关键词的 HTTP 响应落盘 REPLAY_*.json。

用法：
  mitmdump -s tools/mitm_capture_replay.py --listen-host 127.0.0.1 --listen-port 8080

落盘：tools/captures/
  REPLAY_*.json   —— 命中战斗关键词的 HTTP 响应
  WS_*.jsonl      —— WebSocket 帧（逐帧，含方向）
  traffic.log     —— 所有 HTTP 请求/响应摘要（含请求体前 200 字）
"""
import os
import re
import json
from datetime import datetime

from mitmproxy import http, websocket

HERE = os.path.dirname(os.path.abspath(__file__))
CAPTURE_DIR = os.path.join(HERE, "captures")
os.makedirs(CAPTURE_DIR, exist_ok=True)
TRAFFIC_LOG = os.path.join(CAPTURE_DIR, "traffic.log")
WS_LOG = os.path.join(CAPTURE_DIR, "WS_frames.jsonl")

# 命中关键词 => 战斗数据
HIT_KEYWORDS = (
    "finalPower", "battleDetail", "attackFlow", "defenseFlow",
    "gatherPower", "battleLogPanel", "battleView", "viewId",
    "getBattleReport", "battleReport",
)
# 游戏相关域名（重点记录）
GAME_HOSTS = ("bkxgame.com", "qq.com", "wxgateway.com")

_ws_frame_count = 0


def _ts():
    return datetime.now().strftime("%Y%m%d-%H%M%S-%f")[:-3]


def _safe(s):
    return re.sub(r"[^A-Za-z0-9_.-]", "_", str(s))[:60]


def _log(line):
    try:
        with open(TRAFFIC_LOG, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except Exception:
        pass


def request(flow: http.HTTPFlow):
    """记录所有 HTTP 请求（含请求体）"""
    if not isinstance(flow.request, http.Request):
        return
    req = flow.request
    body = ""
    try:
        body = req.text[:300] if req.text else ""
    except Exception:
        pass
    host = req.host
    # 全量记录，但游戏域名标记重点
    tag = "GAME" if any(h in host for h in GAME_HOSTS) else "    "
    _log("%s REQ  %s %s  bodylen=%d body=%s" % (
        _ts(), tag, req.pretty_url[:180], len(req.content or b""),
        body.replace("\n", " ")[:200]))


def response(flow: http.HTTPFlow):
    """记录响应，命中关键词则落盘"""
    resp = flow.response
    if resp is None:
        return
    try:
        text = resp.text
    except Exception:
        text = ""
    host = flow.request.host
    tag = "GAME" if any(h in host for h in GAME_HOSTS) else "    "
    hits = [kw for kw in HIT_KEYWORDS if kw in (text or "")]
    _log("%s RES  %s %s -> %d len=%d hit=%s" % (
        _ts(), tag, flow.request.pretty_url[:140], resp.status_code,
        len(text or ""), ",".join(hits) if hits else "-"))

    if hits and text:
        fn = "%s_REPLAY_%s.json" % (_ts(), _safe(host))
        path = os.path.join(CAPTURE_DIR, fn)
        meta = {
            "_captured_at": datetime.now().isoformat(timespec="milliseconds"),
            "_url": flow.request.pretty_url,
            "_method": flow.request.method,
            "_host": host,
            "_hits": hits,
            "_req_body": (flow.request.text[:500] if flow.request.text else ""),
        }
        try:
            obj = json.loads(text)
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"_meta": meta, "data": obj}, f, ensure_ascii=False, indent=2)
        except Exception:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(meta, f, ensure_ascii=False, indent=2)
                f.write("\n\n--- RAW ---\n" + text)
        print("[REPLAY] %s hits=%s" % (fn, hits), flush=True)


def websocket_message(flow: http.HTTPFlow):
    """抓取 WebSocket 帧（游戏战斗数据走这里）——存原始字节 base64"""
    import base64
    global _ws_frame_count
    try:
        msg = flow.websocket.messages[-1]
        content = msg.content  # bytes，原始帧
        direction = "->" if msg.from_client else "<-"
        _ws_frame_count += 1
        # ★ 存原始字节 base64（无损），绝不用 utf-8 ignore 丢字节
        b64 = base64.b64encode(content).decode("ascii")
        # XOR 0x39 后的近似文本（仅用于关键词命中判断）
        dec = bytes(x ^ 0x39 for x in content)
        text = dec.decode("utf-8", "ignore")
        hits = [kw for kw in HIT_KEYWORDS if kw in text]
        rec = {
            "_ts": datetime.now().isoformat(timespec="milliseconds"),
            "_url": flow.request.pretty_url,
            "_dir": direction,
            "_len": len(content),
            "_hits": hits,
            "_b64": b64,          # 原始帧（无损）
            "_text": text[:2000],  # XOR 后可读文本（判断是否战斗帧）
        }
        with open(WS_LOG, "a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        if hits or len(content) > 100:
            print("[WS] #%d %s len=%d hits=%s text=%s" % (
                _ws_frame_count, direction, len(content), hits, text[:80]), flush=True)
    except Exception as e:
        print("[WS ERR] %s" % e, flush=True)


def done():
    print("[CAPTURE] 会话结束，HTTP命中=%s WS帧数=%d 目录=%s" % (
        len([f for f in os.listdir(CAPTURE_DIR) if "REPLAY" in f]),
        _ws_frame_count, CAPTURE_DIR), flush=True)
