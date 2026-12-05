// 实战4：静态解析三排 vs 实战三排 vs 动态推演三排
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
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,buildBattleSides}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))

const CODES = {
  EOm: 'Z3-__EOmDeDCPODEKmQKDQQ-Q2OGDGDYAIPcKpvLqAkrV6',
  MPO: 'Z3__-MPODeDCPcKKRwDQQ0OmDERCPCDYQ-QYRHvLrAKrgZ',
}
const PET_MIN = L.formationCode.PET_MIN
const LV = 110
const slotsOf = (code) => {
  const dec = L.formationCode.decode(code)
  const slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) {
      const p = L.petsData.filter((x) => x.id === e.heroId)[0]
      if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) })
    } else {
      const h = L.heroesMap[e.heroId]
      if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) })
    }
  })
  return slots
}
const mid = (r) => Math.round((r.min + r.max) / 2)

const att = slotsOf(CODES.MPO)
const def = slotsOf(CODES.EOm)
// 动态推演带阶段追踪（多场取趋势，阶段和值只看量级）
{
  const sides = L.buildBattleSides(att, def, LV, LV, 0, 0)
  for (let i = 0; i < 3; i++) battle.runOnce(sides.ours, sides.enemy, { trace: 1 })
}
const r = L.calcAll({ ours: { slots: att }, enemy: { slots: def } }, LV, LV)
console.log('静态解析  攻 前/中/后', mid(r.ours.rows.front) + '/' + mid(r.ours.rows.mid) + '/' + mid(r.ours.rows.back), '和', mid(r.ours.total))
console.log('静态解析  守 前/中/后', mid(r.enemy.rows.front) + '/' + mid(r.enemy.rows.mid) + '/' + mid(r.enemy.rows.back), '和', mid(r.enemy.total))
console.log('实战      攻 前/中/后 3027/15220/1944 和 20191 | 守 2058/15412/1483 和 18953')
console.log('静态-实战 攻和', mid(r.ours.total) - 20191, ' 守和', mid(r.enemy.total) - 18953)
console.log('攻中排静态', mid(r.ours.rows.mid), '- 15220 =', mid(r.ours.rows.mid) - 15220)
console.log('守中排静态', mid(r.enemy.rows.mid), '- 15412 =', mid(r.enemy.rows.mid) - 15412)
// 敌方对攻方的减益明细（静态口径把减益全计入了，若动态没roll中会偏高）
console.log('攻方被敌减益合计', JSON.stringify(r.ours.detail && r.ours.detail.enemyDebuffs || null))
console.log('守方被敌减益合计', JSON.stringify(r.enemy.detail && r.enemy.detail.enemyDebuffs || null))
