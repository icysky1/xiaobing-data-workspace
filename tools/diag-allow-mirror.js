// 验证：放开「排除敌方英雄」后，动态评估是否择优（而非一味镜像）——多场景看镜像度+胜率
const fs = require('fs'), path = require('path'), Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = process.cwd()
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,buildBattleSides}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const opt = require(path.join(ROOT, 'xiaobing-data/utils/lineupOptimizer.js'))

const CODES = {
  Z37: 'Z37__COSGkOUNEEIQcGmPuO0O4GyAUGwPqAIQBvLqgNTX4',
  Z3f: 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmG3vLpArRmV',
}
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
function dynEval() {
  return (o, ef) => {
    const foe = ef && ef.slots ? ef.slots : ef
    const s = L.buildBattleSides(o, foe, 110, 110, 0, 0)
    const j = battle.createJob({ ours: s.ours, enemy: s.enemy, sims: 4, opt: {} })
    let rr; do { rr = j.step(100) } while (!rr.done)
    const st = rr.stats
    return { score: (st.ours.total - st.enemy.total) + (st.winRate - 0.5) * 200, ours: st.ours.total, enemy: st.enemy.total }
  }
}
function run(enemyCode, petName, exclude) {
  const E = slotsOf(CODES[enemyCode])
  const pet = L.petsData.filter((p) => p.name === petName)[0]
  const job = opt.createJob({
    calcAll: L.calcAll, makeSlots: L.makeSlots, heroCard: L.heroCard, petCard: L.petCard,
    heroesMap: L.heroesMap, enemySlots: E, pet, pets: [pet], bannedNames: [],
    dynEval: dynEval(), excludeEnemyHeroes: exclude, maxEvals: 600, maxPasses: 2,
  })
  let r; do { r = job.step(300) } while (!r.done)
  const slots = job.toSlots(r.state)
  const s = L.buildBattleSides(slots, E, 110, 110, 0, 0)
  const j = battle.createJob({ ours: s.ours, enemy: s.enemy, sims: 200, opt: {} })
  let v; do { v = j.step(100) } while (!v.done)
  // 镜像度：我方 16 英雄中有多少与敌方同号位/同名
  const enemyNames = E.map((x) => x.unit && x.unit.name).filter(Boolean)
  const ourNames = slots.map((x) => x.unit && x.unit.name).filter(Boolean)
  const samePos = slots.filter((x, i) => x.unit && x.unit.kind !== 'pet' && E[i] && E[i].unit && E[i].unit.name === x.unit.name).length
  const sameName = ourNames.filter((n) => enemyNames.indexOf(n) >= 0).length
  console.log('  ' + enemyCode + '+' + petName + (exclude ? '[排除]' : '[放开]') +
    ': 胜率' + (v.stats.winRate * 100).toFixed(0) + '% 净差' + Math.round(v.stats.ours.total - v.stats.enemy.total) +
    ' 同号位' + samePos + '/16 同英雄' + sameName + '/16')
}
console.log('=== 放开排除后，动态评估是否择优 ===')
;['Z37', 'Z3f'].forEach((code) => {
  ;['帝江', '雷兽', '鸣蛇', '九婴'].forEach((pet) => { run(code, pet, false) })
})
console.log('=== 对照：当前排除行为 ===')
;['Z37', 'Z3f'].forEach((code) => { run(code, '帝江', true) })
