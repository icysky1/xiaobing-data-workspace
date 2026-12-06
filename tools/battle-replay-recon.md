# 游戏战斗回放数据侦察报告（2026-12-07）

## 结论先行
回放数据**不在本地文件缓存**，来自服务器接口 `getBattleReport({eType, viewId})`，
点回放时才联网拉取。但接口返回的 `battleView.detail` 含**三排最终战力 + 逐条战斗日志**，
正是众生平等模拟校准所需的真值。要拿到它需抓包该接口（路径 2）。

## 游戏基本信息
- 小程序 appid：`wx95b8d1c9f729b0af`
- 引擎：Cocos Creator（远程资源 CDN `trading-cdn.bkxgame.com/prod/remote/{game,battle,...}`）
- 主包：`applet/packages/wx95b8d1c9f729b0af/107/`（版本 107，2026-12-04）
- 解包产物：`unpacked/107/{app,scripts}.dec.bin`（AES 解密 + XOR 0x61 后的明文，JS 源码可读）
- 解包工具：`tools/unpack_wxapkg.py`（V1MMWX：6B magic + AES-CBC 前1024B + 单字节XOR 其余；
  key=PBKDF2-SHA1(appid,'saltiest',1000,32), iv='the iv: 16 bytes', xor=appid倒数第2字符=0x61）

## 回放调用链（scripts.dec.bin 中确认）
```
reviewBattle(type, reportId)                       // 战况列表点"回放"按钮
  → getBattleReview(type, reportId)
    → 网络请求 getBattleReport({eType, viewId})     // 服务器接口
      → 返回 battleView:
         .detail            → battleData.battleDetail   ★ 战斗过程数据
         .attacker.lineup / .equips / .simple
         .defender.lineup / .equips / .simple
         .reportId / .townId / .slotId / .guardId / .needRemoveKing
```

## 战斗类型常量（BattleType）
attackTradePVP=商路强袭, attackRob=劫道, attackBack=复仇, attackCity=攻城,
attackBattleCity=攻打野怪, arena=竞技场, arenaBack=竞技场复仇,
**beKing=称王战 → battleType_KingdomGather**, tournament=演武大会,
campaignArena=征战竞技场(跨服), lordArena=领主竞技场(跨服), budo=武道大会, teamArena=结义竞技场。

## battleDetail 结构（从 BattleFlow 类定义 + 消费代码反推，2026-12-07 深挖）
```
BattleFlow 类字段 = 战力演变完整时间线（按顺序）：
  .power                    // 初始战力（showFirstAction 比较先后手）
  .preparePower[n]          // ★ 进场布阵武力/智力：.force / .iQ（n=号位0..17）
  .resetPower               // Map<回合, 效果[]> 重置类
  .skillBook                // Map 兵书效果
  .skillPower               // Map<回合, 效果[]> 英雄技能：每条含 .skillId / .targetsNew / .value
  .eraSkillPower            // Map 时代技/军师技效果
  .schemePower              // Map 锦囊效果
  .schemeAddition           // 锦囊加成数值
  .finalPower               // ★ 三排最终战力数组 [前,中,后]
  .gatherPower              // ★ 助战/集结加成（caculateHelpPower() 取的就是它）
  .grainRate                // 兵粮率，>0 触发"兵粮告急"
  .sigilShows               // 印记展示

★ 关键代码（playResult）：
  finalPower.map(Math.round).unshift(前+中+后+gatherPower)
  → 游戏最终总战力 = 三排和 + 助战加成，直接验证"三排和值"口径，助战加在总战力上

★ 技能效果明细（targetsNew.get(targetIdx)）：
  { force, iQ, ... }  force=武力增量, iQ=智力增量，按目标号位分组
  回合号 = Map 的 key（floor(step/2)），可还原技能释放顺序

battleDetail 还驱动 battleLogPanel.pushLog() 逐条战斗日志（技能效果文本）
```

## 本地缓存排查（均已排除）
- `gamecaches/battle/`：Cocos 纹理缓存（cc.Texture2D/cc.Sprite + png），非战斗记录
- `gamecaches/cacheList.json`：远程资源配置清单（CDN URL → 本地 wxfile 映射）
- `gamecaches/game/`：远程资源 json/png，无 battleDetail/reportId/viewId
- `temp/*.json`：Cocos 资源分片（base64/纹理），非数据
- `mmkvadapterstorage/`：4KB 初始化态，无有效数据
- `miniprogramLog/log5`：今天的运行日志，可能含网络请求痕迹（未深挖）

## 下一步（路径 2 抓包）
1. 微信 PC 端打开游戏 → 战况 → 称王战 → 点一场回放
2. 用 Charles/mitmproxy 抓 `getBattleReport` 请求（带 eType=KingdomGather, viewId）
3. 保存响应 JSON，重点取 `data.battleView.detail.attackFlow.finalPower` 与 defenseFlow
4. 与 battleSim 的三排和值对照，校准众修模拟
5. 服务器只存 50 场，需及时抓取；或反复复现实验积累样本
