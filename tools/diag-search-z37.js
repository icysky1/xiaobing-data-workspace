// 诊断：Z37 敌方 + 我方帝江，为何搜不出能赢的阵容（用户称 Z3f 能赢 Z37）
const fs = require('fs'), path = require('path'), Module = require('module')
let CAPTURED = null
global.Page = (cfg) => { CAPTURED = cfg }
global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = process.cwd()
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,calcAll,buildBattleSides}', LP)
const L = m.exports
const bs = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))

const CODE_Z37 = 'Z37__COSGkOUNEEIQcGmPuO0O4GyAUGwPqAIQBvLqgNTX4'
const CODE_Z3F = 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmG3vLpArRmV'
const PET_MIN = L.formationCode.PET_MIN
function slotsOf(code) {
  const dec = L.formationCode.decode(code), slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) { const p = L.petsData.filter((x) => x.id === e.heroId)[0]; if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) }) }
    else { const h = L.heroesMap[e.heroId]; if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) }) }
  })
  return slots
}
const enemyZ37 = slotsOf(CODE_Z37)
const oursZ3f = slotsOf(CODE_Z3F)
const dijiang = L.petsData.filter((p) => p.name === '帝江')[0]

// 1) 静态：Z3f(我方) vs Z37(敌方)
const rStat = L.calcAll({ ours: { slots: oursZ3f }, enemy: { slots: enemyZ37 } }, 110, 110, 0, 0)
console.log('=== 静态面板 Z3f vs Z37 ===')
console.log('  我方三排和', Math.round((rStat.ours.total.min + rStat.ours.total.max) / 2), '敌方', Math.round((rStat.enemy.total.min + rStat.enemy.total.max) / 2), '净差', Math.round((rStat.ours.total.min + rStat.ours.total.max - rStat.enemy.total.min - rStat.enemy.total.max) / 2))

// 2) 动态：Z3f 打 Z37（把我方神兽换成帝江 —— 用户要求帝江）
function simDyn(oursSlots, enemySlots, label) {
  const sides = L.buildBattleSides(oursSlots, enemySlots, 110, 110, 0, 0)
  const job = bs.createJob({ ours: sides.ours, enemy: sides.enemy, sims: 200, opt: {} })
  let rr; do { rr = job.step(100) } while (!rr.done)
  console.log('  动态 ' + label + ': 胜率 ' + (rr.stats.winRate * 100).toFixed(1) + '% 我方' + Math.round(rr.stats.ours.total) + ' 敌方' + Math.round(rr.stats.enemy.total))
  return rr.stats
}
console.log('=== 动态 200 场 ===')
simDyn(oursZ3f, enemyZ37, 'Z3f原样(含其神兽) vs Z37')
// 我方神兽换帝江：Z3f 里神兽位放帝江
const oursZ3fDijiang = oursZ3f.map((s) => s.unit && s.unit.kind === 'pet' ? Object.assign({}, s, { unit: L.petCard(dijiang) }) : s)
simDyn(oursZ3fDijiang, enemyZ37, 'Z3f换帝江 vs Z37')

// 3) 敌方神兽是谁
const epet = enemyZ37.filter((s) => s.unit && s.unit.kind === 'pet')[0]
console.log('=== 敌方 Z37 神兽 ===', epet ? epet.unit.name : '无')
