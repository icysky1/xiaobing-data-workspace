// 验证克制生成（用户选定单兽 + 动态评估）：不换兽、不镜像、不卡住
// 胜率取决于用户所选那只兽本身强弱，此处只校验「生成行为」正确性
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

function makeDynEval() {
  return (oursSlots, enemySlotsForEval) => {
    const foeSlots = enemySlotsForEval && enemySlotsForEval.slots ? enemySlotsForEval.slots : enemySlotsForEval
    const sides = L.buildBattleSides(oursSlots, foeSlots, LV, LV, 0, 0)
    const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: 4, opt: {} })
    let rr; do { rr = job.step(100) } while (!rr.done)
    const st = rr.stats
    return { score: (st.ours.total - st.enemy.total) + (st.winRate - 0.5) * 200, ours: st.ours.total, enemy: st.enemy.total }
  }
}

let pass = 0, total = 0
// 用两只兽各跑2次：验证「无论用户选哪只，兽都不被换、阵容都不镜像、都不卡」
;['鸣蛇', '雷兽'].forEach((petName) => {
  const picked = petByName[petName]
  for (let trial = 1; trial <= 2; trial++) {
    total++
    const t0 = Date.now()
    const job = opt.createJob({
      calcAll: L.calcAll, makeSlots: L.makeSlots, heroCard: L.heroCard, petCard: L.petCard,
      heroesMap: L.heroesMap, enemySlots: enemy, pet: picked, pets: [picked],
      bannedNames: [], dynEval: makeDynEval(), allowEvolution: true, maxEvals: 600, maxPasses: 2,
    })
    let r; do { r = job.step(300) } while (!r.done)
    const slots = job.toSlots(r.state)
    const dt = (Date.now() - t0) / 1000
    let same = 0, diff = 0
    for (let i = 0; i < 18; i++) {
      const au = slots[i] && slots[i].unit, eu = enemy[i] && enemy[i].unit
      if (!au || !eu || au.kind === 'pet' || eu.kind === 'pet') continue
      if (au.name === eu.name) same++; else diff++
    }
    const petOK = r.pet && r.pet.name === petName       // 不换兽
    const mirrorOK = same === 0 && diff > 0             // 非镜像
    const speedOK = dt < 8                              // 不卡（原 sims16+1200评估 Node 约6.7s，真机放大10s+卡住）
    const ok = petOK && mirrorOK && speedOK
    if (ok) pass++
    console.log('[' + petName + '] 第'+trial+'次('+dt.toFixed(1)+'s,'+job.stats.evals+'评估,'+r.stats.stage+'): 同'+same+'异'+diff+' 兽'+(r.pet?r.pet.name:'?')+' '+(ok?'✅':'❌ '+[!petOK?'换兽':'',!mirrorOK?'镜像':'',!speedOK?'慢':''].filter(Boolean).join('/')))
  }
})
console.log('\n通过 '+pass+'/'+total)
if (pass < total) process.exit(1)
