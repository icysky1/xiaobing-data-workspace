// 验证：真值进场 preparePower 是否落在模拟器静态 effF/effI 区间内
// 若包住，则说明真值波动=基础区间roll，模拟器取中点导致区间形状不符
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
m._compile(
  fs.readFileSync(LP, 'utf8') +
  '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}',
  LP
)
const L = m.exports
const PET_LV = 110
const CAP = path.join(__dirname, 'captures')
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles_1210b.json'), 'utf8'))
const byFrame = {}
data.forEach(r => byFrame[r._frame] = r)

const noToIdx = {}
L.withSlotNo(L.makeSlots()).forEach((s) => { noToIdx[s.no] = s.idx })
function slotsFromLineup(lineup) {
  const slots = L.makeSlots()
  Object.keys(lineup).forEach((k) => {
    const n = Number(k), heroId = lineup[k]
    if (!heroId) return
    const idx = noToIdx[n]
    if (idx === undefined) return
    if (heroId >= L.formationCode.PET_MIN) {
      const p = L.petsData.filter((x) => x.id === heroId)[0]
      if (p) slots[idx] = { ...slots[idx], unit: L.petCard(p) }
    } else {
      const h = L.heroesMap[heroId]
      if (h) slots[idx] = { ...slots[idx], unit: L.heroCard(h) }
    }
  })
  return slots
}

const r = byFrame[47]
const a = slotsFromLineup(r.attacker.lineup)
const d = slotsFromLineup(r.defender.lineup)
const sides = L.buildBattleSides(a, d, PET_LV, PET_LV, 0, 0)

// sides.res.ours 是静态结果，看看结构
console.log('=== sides.res.ours 结构 ===')
console.log(Object.keys(sides.res.ours))
console.log(JSON.stringify(sides.res.ours).slice(0, 800))

// 找单位级 eff 区间：可能在 sides.ours.units 或 res
console.log('\n=== sides.ours 顶层键 ===', Object.keys(sides.ours))
if (sides.ours.units) {
  console.log('units[0] 键:', Object.keys(sides.ours.units[0]))
  console.log('units[0]:', JSON.stringify(sides.ours.units[0]).slice(0, 600))
}
