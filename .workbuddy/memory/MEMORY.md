# 小兵前程·众生平等模拟 项目约定

## 模拟边界（用户拍板 2026-12-05）
- 模拟只回答「这一仗三排谁赢」，胜负判定 = 前/中/后三排最终战力之和直接比较、数值高者胜（平局按±noise），2026-12-05 用户定案；实战4中排校准偏差待收数据。
- 不计入：助战×20%（助战不上场，实测证明）、防守方主战×120%、后备阵容集结加成×45%/30%（同一玩家多阵容，仅1个出战，加成基数=满级总战力：阵容2 817228×45%、阵容3 479178×30%）。这些系数只在实战总战力展示层起作用，不改三排胜负。
- 总战力隐藏差值（乾元1955/龙吟1716/2000）来源未定论，挂起；用户公式「阵容2×45%+阵容3×30%」用引擎1级口径验证不成立（tools/test-lineup23-weight.js），唯一切近命中=6505×30%（6505=常驻助战1301/0.2）。

## 工程要点
- 神兽技能/英雄技能量化解析共用 parseDesc/parseSel/resolvePool（lineup.js），改选择器一处全生效；全库审计脚本 tools/audit-skills.js（英雄619/神兽109条未量化清零）。
- 优化器骨架竞赛：镜像骨架（敌方英雄反打+兽放敌方兽位）是众生平等下最稳起点；seeds 阶段每骨架试兽@前排/后排变体；单兽也精扫 18 格。
- 回归脚本：tools/test-real-battles.js（四场实战复现）、test-counter-final.js（镜像九婴vs帝江 净差+2511@神兽修复后）、test-optimizer.js（≥手工最优3551）、test-lineup23-weight.js、test-pet-skills.js、test-scheme-weaken.js、compare-stages.js（6场真值逐阶段）、test-counter-dynamic.js（4/4）。
- Git 提交用临时身份 git -c user.name="WorkBuddy" -c user.email="workbuddy@local"，每次改动留回滚点。

## 神兽战力定案（2026-12-07 443b174，客户端源码+用户实验+6场真值三重实锤）
- 神兽进场武智 = 自身基础C×阵营 + 同排英雄【基础+羁绊（不含阵营层）】×inherit/100×阵营；继承基数不含阵营/科技/神器/称号/主动技能（客户端 caculateHeroInheritBattleNum，unpacked/107/scripts.dec.bin）。
- C ★ 2026-12-11 抓包定案（推翻 17.5）：**C = 图鉴 fp/sp 最大值 × (1 + petLevel[等级].addAttribute[品质档]/1000)**。5 场纯兽真值零残差：花谜引 lv1=11/32、鸵鼠 lv1=8/22、琴虫 lv39=45.782/133.184（倍率4.162=1+3162/1000）。与站位无关。旧 17.5 = SSSS@100级，故 SSSS 准、SS 高估 60%；1.87 只是面板展示层（含阵营/星级）。品质档 D0 C1 B2 A3 S4 SS5 SSS6 SSSS7 U8。实现在 `xiaobing-data/utils/petBase.js` + `data/petLevel.js`（生成脚本 tools/gen_pet_level_data.py），回归 tools/test-pet-base-1211.js（10/10）。
- 两兽继承系数均85/85（data/pets.js，petsData=data/pets.js 而非 pages/pets/pets.json）；注意 inherit 单位是**百分数**（85=85%），不是千分数。
- 神兽有自身基础（用户极限实验：英雄全拿下+神器卸下后鸣蛇仍武/智≈7000），不要回退成纯继承。
- 修复后：进场态误差平均1.1%/最大2.6%（36/36达标），frame95胜负翻转已修；实战4攻方胜率19.8%→40.7%（仍未过半，中排校准偏差待收数据）。
- 诊断坑：battleSim res.units 是跳过空位的紧凑数组，定位神兽按 slotIdx find（diag-pet-self-base.js）。

## 克制阵容生成（2026-12-06 e148a88）
- 生成必须是「针对敌方的差异化阵容」，不是镜像。三处缺一不可：①优化器自动把敌方在阵英雄加入 bannedNames（excludeEnemyHeroes 开关）；②神兽候选放开 petAll（不再锁当前选中只）；③evaluate 用 dynEval 动态战斗评估（16场三排和净差+胜率），因静态 calcAll 不算单挑腰斩、与实战胜负脱节（偏科强阵静态+1974却动态0%胜率）。固定种子 PRNG(mulberry32 by hashSlots) 保证同阵容可复现，避免采样噪声让搜索横跳。
- 敌方极端偏科阵容（如隋×10+18%堆前排22714）的克制策略=田忌赛马：弃前排、堆中排，让敌方前排空转+单挑腰斩。耗时约11s，16场稳定、8/12场会偶发翻车不要降。验证 tools/test-counter-dynamic.js（4/4 胜率~100%）。
- 评估口径铁律：凡「生成/优化阵容」的胜负评判一律用动态 battleSim，不用静态 calcAll 净差；只有纯面板展示/诊断用静态。
- 神兽锁定用户选定（2026-12-06 f243df3）：克制生成 pets 必须用 pickedPets()（面板选定单只），不要放开 petAll——全兽粗筛会对上百只兽各跑16场评估卡在「神兽择优」。优化器只为选定兽挑格位，阶段名「神兽定位」。用户要的是"用我选的兽生成克制阵容"，胜率随兽本身强弱（偏科敌方下雷兽99.9%/鸣蛇3%），生成器不擅自换兽。

## 羁绊/阵营优先生成（2026-12-08 40eca99→e4882be→adf6c45 用户定案）
- **进化英雄可用**（用户澄清：进化版+羁绊/阵营=更高战力），全形态池搜索。
- **共鸣两级生成 v2（adf6c45，用户定案：共鸣优先级低于阵营+普通羁绊，普通玩家共鸣英雄极少）**：generateCounter 两级——std 级 allowResonance:false 排除 cf=1 英雄（全库仅 13 张、全为戏魂前缀）→ 400 场验证 ≥50% 采用（提示「无共鸣，阵营+羁绊阵容」）；<50% 回退 full 级共鸣作补充。实测秦堆强敌（Z3 秦×9+巅峰=22%时代）std 级 100% 胜率共鸣=0，优于含戏魂堆的 62%——排除戏魂改变搜索轨迹落入更好盆地。
- **同基础英雄不得同阵**（游戏规则：拥有进化形态后基础形态消失）：EVO_RE=/^(飞仙|戏魂|黄金甲|赛博)·/（曾漏赛博·导致赛博·蚩尤+蚩尤同阵的 bug）。基础卡带 evolve 字段指向进化形态 id。回归检测在 tools/test-generator-quality.js（模拟两级流程：std<50%→full；共鸣数断言）。
- 阵营 buff 单位已修：teamBuff pct 0.4~1.8=4%~18% 小数，setEraPct 用百分点（×100），eraPctFor 用小数（eraSkillPts/100）；此前被低估百倍导致排序无视阵营堆。
- evaluate 偏好项 fetterBias **默认=1 勿改**：=0 或 2 会让退火落入差盆地（帝江镜像 92%→2~4%），=1 稳定好盆地（89%）；SYN_EVAL_UNIT=2、SYN_SORT=2000。诊断接口 job.synOfState/bondCountOfState；applyGenerated 展示层级说明+「羁绊/阵营协同 X（激活羁绊 N/16）」。
- 验证：test-generator-quality.js（雷兽：弱敌 std 62%/帝江镜像回退 full 90%，共鸣合规）、test-counter-dynamic.js（4/4）、test-fetter-bias.js（3敌方标定）。
- **田忌赛马解释口径（用户问「为何靠前排赢」）**：胜负=三排和直接比较；前排=f×1.5、中排=f+i、后排=i；单挑=50% 概率双方前排武力最高英雄对决败者武-50%（神兽不参与）；军师技=双方后排智力比较胜方发动。敌方堆中排时最优=抢最便宜的前排；神兽技能目标排与站位无关，站位只决定继承基数。同阵容鸣蛇 vs 马交实测 79% 胜（继承 85/85 vs 70/70），用户「品质高应胜」判断正确。

## 军师技定档 + 战力 roll（2026-12-10 定案，客户端源码+41场回放双实锤）
- **口径**：判定值 = 双方后排 6 个号位(3,6,9,12,15,18) 在「阵营技后、军师技前」的技能结算智力之和（客户端 `getBackBattleNum` @game.js:310351 + `backPostion` [3,6,9,12,15,18]）；`ratio = min/max×1000` 落 `SCHEME_TABLE` 区间定档；**只有强方发动**（弱方不发动＝静态 `own<opp return` 的口径），效果削对方（L1-3 前排武力 4/5/6%，L4-8 全体武智 7/10/15/20/30%）。
- **落地**：`battleSim.backIntelSum` + `fireScheme`，runOnce 在阵容技后取 backI 当场定档；`lineup.js` 用 `schemeSpec` 传规格、`sidePackets` 不再发静态档位报文。**相等必须掷硬币**，固定判我方会给镜像白送军师技（53%→68%）。
- **验证**：41 场回放 胜负方向 41/41、发动方一致 40/41、档位一致 33/41（未中全在边界±30‰）、三排和误差 5.3%。
- **roll**：`DEFAULTS.roll=0.05`（逐单位进场 F/I 均匀浮动，复现真值波动：12场组 真4.1% vs 模拟5.7%）；**搜索/优化阶段必须 `roll:0`**，否则候选比较变掷骰子（帝江镜像 89%→49%、优化净差 3551→2627）。
- **残留更新（2026-12-11）**：①敌方神兽等级**已解决**——回放 skillPower 的 skillId 分档可精确反推（pets.json unlockLevels，工具 tools/replay-infer-petlv-solo.js）；此前"未知"只是旧回放没抓到神兽技能档，新抓3场鸣蛇≥90/人鱼≥45。②"武力最高N名"落点已修（2026-12-10 动态当前武力排序）。③单挑-50%**确认计入终局**——新抓到 detail.soloNew/soloAfter 字段（正键我方号位/负键敌方号位，败者武力减半），引擎 topFront() 口径正确；旧"看不到腰斩"是号位映射错误（误把 preparePower 数组前6当号位1-6，实际前排=1/4/7/10/13/16）导致的误判。

## 增幅机制（2026-12-05 实战4实锤）
- 「受到所有技能加成效果+50%」：被增幅单位后续技能正增量×1.5，负增量不放大；号位技/阵营技都放大。battleSim fireRaw amp 分支 + applyActiveDelta 乘数，报文由 sidePackets kind:'amp' 提供。
- computeSide trace 模式必须剔除 amp 效果：静态期望折算（随机1名+50%→全体×1.1）与动态实放双重计入，且经 era 快照复利放大。静态面板折算保留。

## 抓包环境（PC 微信，2026-12-11 固化）
- 开工照 `工作记录与抓包方法总结.md` §2.4「一分钟开工清单」执行，勿再摸索。固定项：mitmproxy 12.3.1 在 `.workbuddy/binaries/python/versions/3.13.12/`，exe=`Scripts/mitmdump.exe`，CA 在 `~/.mitmproxy/`（已受信，勿删），监听 127.0.0.1:8080，落盘 `tools/captures/WS_frames.jsonl`。
- 起服务必须用 exe 全路径（`python -m mitmproxy.tools.main` 静默不起监听）；代理开关用 `python tools/proxy.py on|off`（reg.exe 被安全策略拉黑）。
- 重装命令 `python -m pip install "mitmproxy==12.3.1"` 必须直连，镜像会 `No matching distribution`。
- 抓完 `tools/stop_capture.bat` 关代理，并彻底重启微信，否则游戏登不上。
