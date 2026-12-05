// 隔离验证穷奇·背水一战「敌方军师技效果-10%」：固定双方后排智力，只换我方神兽
// 穷奇Lv1-4 只激活 凶神临(前排)+背水一战；马交Lv1-24 只激活 律动(中排) → 双方后排智力都不变，
// 敌方军师技档位相同 → 敌方 scheme pf 应正好差 10 个百分点
const fs = require('fs')
const path = require('path')
const Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const cloudPath = path.join(__dirname, '..', 'xiaobing-data/utils/cloud.js')
const cm = new Module(cloudPath)
cm.filename = cloudPath; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }
require.cache[cloudPath] = cm
const ROOT = path.join(__dirname, '..')
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t')
m.filename = LP
m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,petAll,formationCode}', LP)
const L = m.exports

const CODE = 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmObvLpA_qV3'
const dec = L.formationCode.decode(CODE)
const PET_MIN = L.formationCode.PET_MIN
const heroes = L.formationCode.withRowCol(dec.heroes).filter((e) => e.heroId < PET_MIN).map((e) => L.heroesMap[e.heroId])
// 敌方照抄原阵（含后排强智力）
const enemySlots = L.makeSlots()
L.formationCode.withRowCol(dec.heroes).forEach((e) => {
  const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
  if (e.heroId >= PET_MIN) return
  enemySlots[idx] = Object.assign({}, enemySlots[idx], { unit: L.heroCard(L.heroesMap[e.heroId]) })
})
// 我方：同一批英雄重排——智力最低的 3 名放后排（保证敌后排 > 我后排，敌方军师技发动），其余前排/中排
const sorted = heroes.slice().sort((a, b) => (a.iq || 0) - (b.iq || 0))
const back3 = sorted.slice(0, 3)
const rest = heroes.filter((h) => back3.indexOf(h) < 0)
const oursSlots = L.makeSlots()
rest.slice(0, 6).forEach((h, i) => { oursSlots[12 + i] = Object.assign({}, oursSlots[12 + i], { unit: L.heroCard(h) }) })
rest.slice(6, 12).forEach((h, i) => { oursSlots[6 + i] = Object.assign({}, oursSlots[6 + i], { unit: L.heroCard(h) }) })
rest.slice(12).forEach((h, i) => { oursSlots[3 + i] = Object.assign({}, oursSlots[3 + i], { unit: L.heroCard(h) }) })
back3.forEach((h, i) => { oursSlots[i] = Object.assign({}, oursSlots[i], { unit: L.heroCard(h) }) })

const pet = (n) => L.petAll.filter((p) => p.name === n)[0]
function schemeInfo(oursPet) {
  const slots = oursSlots.slice()
  if (oursPet) slots[17] = Object.assign({}, slots[17], { unit: L.petCard(oursPet) }) // 18号位（后排空格）
  const r = L.calcAll({ ours: { slots: slots }, enemy: { slots: enemySlots } }, oursPet ? 3 : 110, 110)
  return r.enemy.detail.scheme
}
const sNone = schemeInfo(null)
const sQ = schemeInfo(pet('穷奇'))
const sM = schemeInfo(pet('马交'))
console.log('无兽     敌方军师技:', JSON.stringify(sNone))
console.log('我方穷奇3 敌方军师技:', JSON.stringify(sQ))
console.log('我方马交3 敌方军师技:', JSON.stringify(sM))
if (sQ.pf !== undefined && sM.pf !== undefined) {
  console.log('穷奇 vs 马交（同档位时 pf 差应 = 10）:', (sM.pf - sQ.pf).toFixed(1))
}
