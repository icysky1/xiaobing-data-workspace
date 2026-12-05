// 多口径计算阵容2/3战力，校准主战EOm，排查1955的构成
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
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,collectSide,basePowerOf,computeSide}', LP)
const L = m.exports

const CODES = {
  EOm: 'Z3-__EOmDeDCPODEKmQKDQQ-Q2OGDGDYAIPcKpvLqAkrV6',
  L2: 'Z37__CEMPuPqGyEIOaGwGkOUGmG4O0OSAUEGG7vK6Aj3T5',
  L3: 'Z3--_AOiACAEPYDkDoCICKMCDwCCKkDuKwDiCMuOwm',
}
const LV = 110
const slotsOf = (code, noPet) => {
  const dec = L.formationCode.decode(code)
  const slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= L.formationCode.PET_MIN) {
      if (noPet) return
      const p = L.petsData.filter((x) => x.id === e.heroId)[0]
      if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) })
    } else {
      const h = L.heroesMap[e.heroId]
      if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) })
    }
  })
  return slots
}
const empty = L.makeSlots()
const mid = (r) => Math.round((r.total.min + r.total.max) / 2)

function allMetrics(code, noPet) {
  const slots = slotsOf(code, noPet)
  const col = L.collectSide(slots, LV, 0)
  const bp = L.basePowerOf(col) // 基础战力：阵营+羁绊，无主动技能
  const r = L.computeSide(col, []) // 静态总战力（含技能期望，无敌方效果）
  // 纯底子：所有单位 1级武智中值直和（不含任何效果）
  let pure = 0
  col.units.forEach((u) => {
    pure += ((u.baseFmin + u.baseFmax) / 2 + (u.baseImin + u.baseImax) / 2)
  })
  return { base: Math.round(bp.power), stat: mid(r), pure: Math.round(pure) }
}

const eo = allMetrics(CODES.EOm)
const l2 = allMetrics(CODES.L2)
const l3 = allMetrics(CODES.L3)
const l2n = allMetrics(CODES.L2, true)
console.log('口径         | 主战EOm(校准:实战主战值17814/20191) | 阵容2  | 阵容2无兽 | 阵容3')
console.log('纯底子       ', eo.pure, l2.pure, '-', l3.pure)
console.log('基础战力     ', eo.base, l2.base, l2n.base, l3.base)
console.log('静态总战力   ', eo.stat, l2.stat, l2n.stat, l3.stat)
console.log('')
console.log('=== 组合排查（目标1955）===')
const trials = [
  ['0.45×L2基础 + 0.30×L3基础', 0.45 * l2.base + 0.30 * l3.base],
  ['0.45×L2静态 + 0.30×L3静态', 0.45 * l2.stat + 0.30 * l3.stat],
  ['0.45×L2纯   + 0.30×L3纯  ', 0.45 * l2.pure + 0.30 * l3.pure],
  ['0.45×L2无兽基础+0.30×L3基础', 0.45 * l2n.base + 0.30 * l3.base],
  ['0.45×L2无兽静态+0.30×L3静态', 0.45 * l2n.stat + 0.30 * l3.stat],
  ['0.45×L2无兽纯 +0.30×L3纯  ', 0.45 * l2n.pure + 0.30 * l3.pure],
  ['仅 0.30×L3静态            ', 0.30 * l3.stat],
  ['仅 0.30×L3基础            ', 0.30 * l3.base],
  ['仅 0.30×L3纯              ', 0.30 * l3.pure],
  ['0.30×(1301/0.2)=0.30×6505 ', 0.30 * 6505],
]
trials.forEach(([k, v]) => console.log(k, Math.round(v), '与1955差', Math.round(v - 1955)))
