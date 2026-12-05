// 验证动态评估克制生成：页面真实参数（ban敌方 + 全兽 + dynEval），跑4次确认差异化且稳定能赢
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
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,buildBattleSides,rankPctOf}', LP)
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
const allPets = L.petsData.slice()
const PET_MING = petByName['鸣蛇']

// 页面同款 dynEval
function makeDynEval() {
  return (oursSlots, enemySlotsForEval) => {
    const foeSlots = enemySlotsForEval && enemySlotsForEval.slots ? enemySlotsForEval.slots : enemySlotsForEval
    const sides = L.buildBattleSides(oursSlots, foeSlots, LV, LV, 0, 0)
    const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: 16, opt: {} })
    let rr; do { rr = job.step(100) } while (!rr.done)
    const st = rr.stats
    return { score: (st.ours.total - st.enemy.total) + (st.winRate - 0.5) * 200, ours: st.ours.total, enemy: st.enemy.total }
  }
}
function dynWin(oursSlots, n) {
  const sides = L.buildBattleSides(oursSlots, enemy, LV, LV, 0, 0)
  const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: n, opt: {} })
  let r; do { r = job.step(400) } while (!r.done)
  return +(r.stats.winRate * 100).toFixed(1)
}

let pass = 0
for (let trial = 1; trial <= 4; trial++) {
  const t0 = Date.now()
  const job = opt.createJob({
    calcAll: L.calcAll, makeSlots: L.makeSlots, heroCard: L.heroCard, petCard: L.petCard,
    heroesMap: L.heroesMap, enemySlots: enemy, pet: PET_MING, pets: allPets,
    bannedNames: [], dynEval: makeDynEval(), allowEvolution: true, maxEvals: 1200, maxPasses: 2,
  })
  let r; do { r = job.step(300) } while (!r.done)
  const slots = job.toSlots(r.state)
  let same = 0, diff = 0
  for (let i = 0; i < 18; i++) {
    const au = slots[i] && slots[i].unit, eu = enemy[i] && enemy[i].unit
    if (!au || !eu) continue
    if (au.kind === 'pet' || eu.kind === 'pet') continue
    if (au.name === eu.name) same++; else diff++
  }
  const win = dynWin(slots, 1500)
  const ok = same === 0 && win >= 50
  if (ok) pass++
  console.log('第'+trial+'次('+((Date.now()-t0)/1000).toFixed(1)+'s,'+job.stats.evals+'评估): 同'+same+'异'+diff+' | 兽'+(r.pet?r.pet.name:'?')+' | 胜率'+win+'% '+(ok?'✅':'❌'))
}
console.log('\n通过 '+pass+'/4')
if (pass < 4) process.exit(1)
