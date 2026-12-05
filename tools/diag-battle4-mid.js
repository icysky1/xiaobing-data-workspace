// 实战4 中排差距诊断：单场 debug 输出双方各单位的 f0/addF/addI/pf/df
// 实战：攻 MPO 三排 3027/15220/1944（和 20191） vs 守 EOm 2058/15412/1483（和 18953）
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
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,buildBattleSides}', LP)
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

const sides = L.buildBattleSides(slotsOf(CODES.MPO), slotsOf(CODES.EOm), LV, LV, 0, 0)
// 直接单场结算并取 debug 载荷
const res = battle.runOnce(sides.ours, sides.enemy, { debug: 1, seed: undefined })
const dbg = res.units
const show = (tag, list, rows) => {
  console.log('==== ' + tag + ' ====')
  const rowName = (u) => (u.row === 'front' ? '前' : u.row === 'mid' ? '中' : '后')
  // battleSim debug units don't carry row; map via sides
  const src = tag === '攻方 MPO' ? sides.ours.units : sides.enemy.units
  list.forEach((u, i) => {
    const s = src[i] || {}
    const fEnd = Math.round((u.f0 + (u.addF || 0)) * (u.df || 1)) * (u.halfF ? 0.5 : 1)
    const iEnd = Math.round((u.i0 !== undefined ? u.i0 : 0) + (u.addI || 0))
    if (s.row === 'mid' || s.row === 'front' || s.row === 'back')
      console.log(' ', rowName(s), u.name, 'f0=' + u.f0, 'addF=' + (u.addF || 0), 'df=' + u.df, 'pf=' + u.pf, iEnd !== undefined ? 'iEnd~' + iEnd : '', u.halfF ? 'HALF' : '', u.silenced ? 'SIL' : '')
  })
}
show('攻方 MPO', dbg.ours)
show('守方 EOm', dbg.enemy)
console.log('（对照实战：攻 中 15220 / 守 中 15412）')
