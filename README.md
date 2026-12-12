# 小兵数据站 · 众生平等模拟器 工作区

> 换机交接总入口。最后更新：2026-12-12。
> 本仓库是「小兵数据站」微信小程序 + **众生平等战力模拟器**（核心校准工程）的完整工作区。
> 目标：clone 到任意一台电脑后，可立即继续开发、回归验证、抓包取真值、校准对账。

---

## 1. 项目是什么

一个游戏（手游《小小曹操传》类）数据工具站，主体是微信小程序 **小兵数据站**，当前工作重心是其中的 **众生平等模拟** 页面：

- **众生平等**：全员按 1 级基础值，只拼羁绊 / 阵营 / 阵容技 / 英雄技能 / 神兽，模拟「这一仗三排谁赢」。
- **核心工程**：用真实战斗回放（抓包 → 解包 → 真值）反标定模拟器，使进场态、技能后、军师技后、最终三排都与服务端一致。已经过 61 场战斗、122 个对战侧的全量对账。
- **克制阵容生成**：针对敌方阵容，用退火搜索生成差异化克制阵容（田忌赛马策略），用动态 battleSim 评估胜负。

关键口径、勿改参数、定案结论全部沉淀在 `.workbuddy/memory/MEMORY.md`，**换机后第一件事就是读它**。

---

## 2. 换机首次设置

### 2.1 拉取代码

```bash
git clone https://github.com/icysky1/xiaobing-data-workspace.git .
```

- 必须克隆到**任务目录根**（`git clone <url> .`），不要嵌套子目录。
- 仓库为私有；GitHub 国内直连不稳，需先开本机代理（Clash / v2rayN 等）。
- 凭据走 Git 凭据管理器（Windows Credential Manager）；换机需重新登录 GitHub（HTTPS 会弹窗或用 PAT）。

### 2.2 环境依赖

| 依赖 | 版本 / 说明 |
|---|---|
| Node.js | v22+（本项目用 v22.23.4）。回归脚本均为 `node tools/xxx.js` |
| Python | 3.10+（本项目用 3.13）。用于抓包解析 / 配置解码 / 解包脚本 |
| 微信开发者工具 | 导入 `xiaobing-data/` 目录，继续用测试号 AppID |
| mitmproxy | 仅抓包需要，见 §6 |

脚本无 `npm install` 硬性依赖（工作区自带 webpack 产物），`xiaobing-data/package.json` 里的 cloud-sdk 联调用，本地回归不需要。

### 2.3 小程序预览标记（每台电脑各自维护，不入库）

在任务根目录新建 `.wbapp_<appId>.genie`，格式：

```
appId: <与 .workbuddy/applications.yaml 的 locator 一致>
name: 小兵数据站
localDir: <本机工作区绝对路径>\xiaobing-data
appType: miniprogram
```

当前 `applications.yaml` 的 locator 是 `wbapp_1VPgE5qQVfK73Al8nZsWHD`，所以文件名应为 `.wbapp_1VPgE5qQVfK73Al8nZsWHD.genie`；`localDir` 必须写**本机实际路径**（盘符/用户名不同必须改），否则预览找不到工程。两个旧 genie 文件不要动（被 `.gitignore` 忽略，本机保留即可）。

---

## 3. 目录结构

| 路径 | 用途 | 入库 |
|---|---|---|
| `xiaobing-data/` | 小程序完整源码（图鉴、众生模拟、挖宝、结义文案、题库等） | ✅ |
| `xiaobing-data/data/` | 运行期数据表（含 `petLevel.js` 神兽成长表、`pets.js`、`heroes.js` 等） | ✅ |
| `xiaobing-data/utils/` | 核心逻辑：`battleSim.js`（战斗模拟）、`petBase.js`（神兽自身基础公式） | ✅ |
| `xiaobing-data/pages/lineup/` | 众生平等模拟页面（`lineup.js/wxml/wxss`） | ✅ |
| `data/` | 游戏数据 JSON 源 + 宝物/跑商参考报表 | ✅（除 `configs/`） |
| `quiz-app/` | 网页题库（可直接部署） | ✅ |
| `tools/` | 校准、回归、抓包、解码、解包脚本（见 §5） | ✅ |
| `tools/captures/` | 回放真值 / 对账基准（**换机对账必需**，见 §4） | ✅（按白名单） |
| `.workbuddy/memory/` | 项目记忆日志（按日期） + `MEMORY.md` 长期约定 | ✅ |
| `工作记录与抓包方法总结.md` | 抓包/协议/换机总索引（**重要**，见 §6） | ✅ |
| `同步说明.md` | 精简版同步约定补充 | ✅ |

---

## 4. 校准数据（换机对账基准）

`tools/captures/` 下按 `.gitignore` 白名单入库的文件，**换机后对账、回归必需，勿删**：

- `replay_truth.json`、`replay_truth_1210b.json`：真值整理结果。
- `replay_battles.json`、`replay_battles_1210b.json`、`replay_battles_1211*.json`：battleView 明文（共 61 场唯一战斗，按 `reportId` 去重；其中 16 场为众生平等、54 场含神兽）。
- `stage_compare.json`、`final_range_61.json`、`final_range_compare.json`、`newrecords_compare.json`：逐阶段 / 最终战力对账结果。
- `_baseline_6/`：最早 6 场基线。
- `WS_frames.jsonl`：原始 WebSocket 抓包帧（加密 base64，仅作留档，解析用上面的 json 即可）。

> 重新生成这些真值需要用户在游戏里逐场点开回放抓包，流程见 §6；**正常情况下直接用入库的即可**。

---

## 5. 回归脚本（换机后必跑，确认引擎没坏）

所有脚本在工作区根目录执行，`node tools/xxx.js`：

| 脚本 | 用途 |
|---|---|
| `test-pet-base-1211.js` | 神兽自身基础公式（图鉴 fp/sp 最大值 × 成长倍率）10/10 零残差 |
| `test-real-battles.js` | 四场真实阵容复现，三排多数制判定 |
| `test-counter-dynamic.js` | 克制生成动态评估（4/4，不换兽不镜像不卡住） |
| `test-generator-quality.js` | 生成质量（共鸣两级策略、同基础英雄不撞车） |
| `test-optimizer.js` | 优化器 ≥ 手工最优 |
| `test-pet-skills.js` / `test-scheme-weaken.js` / `test-fetter-bias.js` | 神兽技能 / 军师技削弱 / 羁绊偏好 |
| `final-range-61.js [N]` | **61 场全量对账**：回落区间真值 vs 模拟（N=60 跑全量，约 1~2 分钟） |
| `compare-stages.js [sims] [frames]` | 逐阶段对比（进场/技能/终值） |
| `verify-*.js` | 军师技口径、roll 波动、客户端公式等各类专项验证 |

**搜索/优化阶段必须 `roll:0`**（否则候选比较变掷骰子）；**展示/对账用 `roll:0.05`**。详见 `MEMORY.md`。

---

## 6. 抓包取真值（换机后照此重做，勿重复摸索）

完整方法见根目录 **`工作记录与抓包方法总结.md`**（总索引，§2 是抓包与协议详解）。要点：

1. **协议**：帧头 `px`，key 由 byte[2]/[3] 偶数位拼成，对 byte[4:] XOR；`cmd='RespBattleReport'` 时 body 再解一层 BON → `battleView`。完整算法见该文档 §2.2（旧的 XOR 0x39 已作废）。
2. **PC 微信抓包**：mitmproxy 12.3.1，用 `Scripts/mitmdump.exe` 全路径起，监听 `127.0.0.1:8080`，插件 `tools/mitm_capture_replay.py`；代理开关用 `python tools/proxy.py on|off`（`reg.exe` 被安全策略拉黑）；抓完必须关代理并**彻底重启微信**。
3. **换新机才需重做**：`pip install mitmproxy==12.3.1`（直连，别加镜像）→ 生成新 CA → `certutil -user -addstore Root ~/.mitmproxy/mitmproxy-ca-cert.cer` → 手机装 `mitm.it` 证书 → WiFi 代理指向新机。
4. **解析链路**：`mitmdump 落 WS_frames.jsonl` → `python tools/parse_replay_ws.py` → `replay_battles.json` → `node tools/reconcile-replay.js` → `replay_truth.json` → `node tools/compare-stages.js` 对账。

---

## 7. 未入库项（可再生，换机后按需重建）

以下被 `.gitignore` 刻意排除，**不影响 clone 即用的核心工作**，需要时按方法重建：

| 未入库 | 原因 | 重建方法 |
|---|---|---|
| `data/configs/`（60MB 解码快照） | 可从微信缓存重新解码 | `tools/decode_config.py` |
| `unpacked/`、`unpacked-v103/`、`unpacked-v104/` | 客户端逆向解包，非运行必需 | `tools/unpack_wxapkg.py`（V1MMWX 解密） |
| `tools/captures/` 里 41MB 原始抓包、日志、备份帧、图片缓存 | 临时产物 | 真值已解析入库；需原始帧按 §6 重抓 |
| `*.docx`、`.wbapp_*.genie`、`generated-images/` | 一次性文档 / 本机标记 / 调试图 | 本机各自维护 |

---

## 8. 关键口径速查（换机后 AI 接手先看这条）

- **胜负判定**：众生平等只回答「这一仗三排谁赢」＝三排最终战力之和直接比较。三排加权：前排 ΣF×1.5、中排 Σ(F+I)、后排 ΣI。
- **神兽自身基础（12-11 抓包定案，推翻 17.5）**：`图鉴 fp/sp 最大值 × (1 + petLevel[等级].addAttribute[品质档]/1000)`；品质档 D0 C1 B2 A3 S4 SS5 SSS6 SSSS7 U8。进场＝自身基础 + 同排英雄(基础+羁绊，不含阵营)×inherit%(85)。实现在 `utils/petBase.js` + `data/petLevel.js`。
- **军师技**：双方后排 6 号位技能结算智力之和定档，只有强方发动，相等掷硬币。`roll=0.05`，搜索时 `roll:0`。
- **秒杀**：`instantRatio=0.5`，基础战力 ≤ 对方 0.5 倍直接判胜；真值 `flow.power` 含玩家级固定加成（15%~33%），与纯阵容三排加权不同源，临界场判定有偏差，**不要为此改三排公式**。
- ** aura/增幅**：「受到技能加成 +50%」仅放大正增量；`computeSide` trace 模式须剔除 amp 避免双重计入。
- **克制生成**：用选定单兽、动态 battleSim 评估、敌方英雄加入 banned、阵营+普通羁绊优先（共鸣两级策略），评估口径铁律＝动态胜负不用静态净差。

完整定案与勿改参数见 `.workbuddy/memory/MEMORY.md`。

---

## 9. 日常同步节奏

- **开工前**：另一台电脑先说「拉最新代码」→ `git pull`。
- **改动**：只留本地，用户明确说「提交 Git / 推送 GitHub」时，统一 `git add + commit + push`。
- **提交身份**：`git -c user.name="WorkBuddy" -c user.email="workbuddy@local" commit ...`（本机未设全局身份）。
- **冲突**：极少；发生时 `git pull --rebase` 处理后再推。
