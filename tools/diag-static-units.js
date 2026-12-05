// 守方 EOm 静态中排单位分解：进场×被动 / apF(号位技) / era 重放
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
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,collectSide,computeSide,resetUnits}', LP)
const L = m.exports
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
// 单独算守方（无敌方效果）
const col = L.collectSide(slotsOf('Z3-__EOmDeDCPODEKmQKDQQ-Q2OGDGDYAIPcKpvLqAkrV6'), LV, 0)
const res = L.computeSide(col, [])
console.log('守方单独静态 和', mid(res.total), '前/中/后', mid(res.rows.front) + '/' + mid(res.rows.mid) + '/' + mid(res.rows.back))
res.units.forEach((u) => {
  if (u.row !== 'mid') return
  const midF = (u.effFmin + u.effFmax) / 2
  const midI = (u.effImin + u.effImax) / 2
  console.log('  ' + (u.kind === 'pet' ? '[兽]' : '') + u.name, 'effF~' + Math.round(midF), 'effI~' + Math.round(midI), 'f+i=' + Math.round(midF + midI), 'eraAddF~' + Math.round((u._eraAddF || 0)), 'eraApF~' + ((u._eraApF || 0).toFixed(2)), 'apF~' + ((u.apF || 0).toFixed(2)), 'pf~' + (u.pf || 0).toFixed(2), 'pfm~' + (u.pfm === undefined ? 1 : u.pfm).toFixed(3))
})
