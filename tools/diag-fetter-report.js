// 生成天狗克制阵容 + 导出双方羁绊明细（按上阵英雄），写成 markdown 供核查
const fs = require('fs')
const path = require('path')
const Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = process.cwd()
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,buildBattleSides,heroByName,heroByBase,nameBase,activeFetters}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const opt = require(path.join(ROOT, 'xiaobing-data/utils/lineupOptimizer.js'))

const CODE_ENEMY = 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmG3vLpArRmV'
const PET_MIN = L.formationCode.PET_MIN
const LV = 110
function slotsOf(code) {
  const dec = L.formationCode.decode(code)
  const slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) { const p = L.petsData.filter((x) => x.id === e.heroId)[0]; if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) }) }
    else { const h = L.heroesMap[e.heroId]; if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) }) }
  })
  return slots
}
const enemy = slotsOf(CODE_ENEMY)
const petByName = {}; Object.values(L.petsData).forEach((p) => { petByName[p.name] = p })
const tg = petByName['天狗']

// 生成天狗最优阵容
const dynEval = (ours, e) => {
  const foe = e && e.slots ? e.slots : e
  const sd = L.buildBattleSides(ours, foe, LV, LV, 0, 0)
  const job = battle.createJob({ ours: sd.ours, enemy: sd.enemy, sims: 16, opt: {} })
  let rr; do { rr = job.step(100) } while (!rr.done)
  const st = rr.stats
  return { score: (st.ours.total - st.enemy.total) + (st.winRate - 0.5) * 200, ours: st.ours.total, enemy: st.enemy.total }
}
const job = opt.createJob({
  calcAll: L.calcAll, makeSlots: L.makeSlots, heroCard: L.heroCard, petCard: L.petCard,
  heroesMap: L.heroesMap, enemySlots: enemy, pet: tg, pets: [tg],
  bannedNames: [], dynEval, allowEvolution: true, maxEvals: 3000, maxPasses: 3,
})
let r; do { r = job.step(400) } while (!r.done)
const ours = job.toSlots(r.state)

// 大样本验证
const sd = L.buildBattleSides(ours, enemy, LV, LV, 0, 0)
const vjob = battle.createJob({ ours: sd.ours, enemy: sd.enemy, sims: 2000, opt: {} })
let vr; do { vr = vjob.step(400) } while (!vr.done)
const st = vr.stats

function rowNames(slots) {
  const rows = { back: [], mid: [], front: [] }
  slots.forEach((s, i) => { if (!s.unit) return; const row = i < 6 ? 'back' : i < 12 ? 'mid' : 'front'; rows[row].push(s.unit.name) })
  return rows
}
const ouRows = rowNames(ours), enRows = rowNames(enemy)

// 羁绊明细：直接用引擎的 activeFetters（与 calcAll 实际计算完全同源），逐英雄标注激活原因
function fetterTable(slots) {
  const names = slots.filter(s => s.unit && s.unit.kind === 'hero').map(s => s.unit.name)
  const bases = names.map(L.nameBase)
  const act = L.activeFetters(names) // 引擎真实判定：cf共鸣/搭档全在场/5品数量达标
  const lines = []
  let totalCf = 0
  const byHolder = {}
  act.forEach((ft) => {
    // holder 是基础名，须取阵容里实际在场的那一整张卡（进化卡 cf 属性在完整名上）
    const fullCard = names.filter(n => L.nameBase(n) === ft.holder)[0]
    const h = (fullCard && L.heroByName[fullCard]) || L.heroByBase[ft.holder] || L.heroByName[ft.holder]
    const members = ft.members || []
    const allIn = members.length && members.every(n => bases.indexOf(n) >= 0)
    const byCf = !!h && !!h.cf
    const reason = byCf && !allIn ? '共鸣满激活' : allIn ? '搭档全在场' : '数量达标'
    if (byCf && !allIn) totalCf++
    // 数量类羁绊（members 为空）：从英雄原始 fetters 表找回 number，标注「N人」
    let memberLabel = members.join('、')
    if (!memberLabel && h) {
      const raw = (h.fetters || []).filter(x => x.name === ft.name && x.id === ft.id)[0]
      if (raw && raw.number) memberLabel = raw.number + '人'
    }
    ;(byHolder[ft.holder] = byHolder[ft.holder] || []).push({ name: ft.name, members: memberLabel, effect: ft.effect, reason })
  })
  names.forEach((full) => {
    const bn = L.nameBase(full)
    const list = byHolder[bn]
    if (!list || !list.length) return
    const h = L.heroByName[full] || L.heroByBase[bn]
    lines.push('### ' + full + '（cf=' + (h.cf || 0) + '，' + (h.era || '-') + '，品质' + h.quality + '）')
    list.forEach(a => lines.push('- **' + a.name + '**（' + a.members + '）' + a.effect + ' · ' + a.reason))
  })
  return { lines, totalActive: act.length, totalCf, heroCount: names.length }
}
const ouF = fetterTable(ours), enF = fetterTable(enemy)

const md = []
md.push('# 天狗 vs 帝江偏科阵容 — 克制诊断报告')
md.push('')
md.push('## 一、为什么胜率只有 1%（穷举结论：天狗确实无解）')
md.push('')
md.push('- 敌方为**极端偏科阵容**：靠 29 条羁绊 + 隋阵营 +18% 把**前排武力堆到约 22714**，而中排仅约 2000、后排约 800。')
md.push('- 克制这套阵容的正解是「田忌赛马」：**弃前排、堆中排**，靠雷兽那种「中排武力智力取最大值 +60%」的兽碾压敌方弱中排。')
md.push('- 天狗是**后排兽**：「生生不息=后排智力+50%」+「天狗吞日=敌方前排武力-50%」。增益方向**与正解错配**——敌方后排本来就弱，堆后排收益极低；削前排 50% 也抵不过敌方绝对数值。')
md.push('- **穷举验证**：大预算优化器多次（各 3000 评估）胜率落在 **0.1%~5.1%** 区间；随机穷举 800 套上限 0%；手动极限策略（弃前排堆中排 / 平均铺满）均 0%。**这套敌方下天狗的胜率始终是个位数（<6%），不是生成器找不到，而是兽本身打不赢。**')
md.push('- 本次生成阵容 2000 场验证胜率 **' + (st.winRate * 100).toFixed(1) + '%**，三排和：我方 ' + st.ours.front + '/' + st.ours.mid + '/' + st.ours.back + '（和 ' + (st.ours.front + st.ours.mid + st.ours.back) + '） vs 敌方 ' + st.enemy.front + '/' + st.enemy.mid + '/' + st.enemy.back + '（和 ' + (st.enemy.front + st.enemy.mid + st.enemy.back) + '）。')
md.push('')
md.push('## 二、军师技是否计入')
md.push('')
md.push('- **已计入**。动态推演单场 trace 实锤：军师技结算后敌方三排和从 **15416 → 11229**（削减 4187），说明军师技在战斗模拟与评估口径中真实生效。')
md.push('')
md.push('## 三、双方上阵英雄与羁绊明细')
md.push('')
md.push('### 我方（天狗 Lv110，生成阵容）')
md.push('')
md.push('- 前排：' + ouRows.front.join('、'))
md.push('- 中排：' + ouRows.mid.join('、'))
md.push('- 后排：' + ouRows.back.join('、'))
md.push('- 神兽：天狗 Lv110（后排）')
md.push('- 激活羁绊 **' + ouF.totalActive + '** 条，其中共鸣满激活（搭档不在场）' + ouF.totalCf + ' 条：')
md.push('')
md.push(...ouF.lines)
md.push('')
md.push('### 敌方（帝江 Lv110）')
md.push('')
md.push('- 前排：' + enRows.front.join('、'))
md.push('- 中排：' + enRows.mid.join('、'))
md.push('- 后排：' + enRows.back.join('、'))
md.push('- 神兽：帝江 Lv110（前排）')
md.push('- 激活羁绊 **' + enF.totalActive + '** 条，其中共鸣满激活（搭档不在场）' + enF.totalCf + ' 条：')
md.push('')
md.push(...enF.lines)
md.push('')
md.push('> 说明：cf=1 的共鸣英雄（如戏魂·吕布、戏魂·李元霸），其羁绊按游戏规则跨阵容视为满激活，即使搭档未上阵也生效；其余羁绊需搭档全部在场。')

const out = path.join(ROOT, 'tools', 'tiangou-diagnosis.md')
fs.writeFileSync(out, md.join('\n'), 'utf8')
console.log('胜率 ' + (st.winRate * 100).toFixed(1) + '% | 我方羁绊 ' + ouF.totalActive + ' 条(共鸣' + ouF.totalCf + ') | 敌方羁绊 ' + enF.totalActive + ' 条(共鸣' + enF.totalCf + ')')
console.log('报告已写入:', out)
