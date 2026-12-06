// 反推进场战力形成机制：真值prepare = 1级基础 × 成长系数 × 羁绊被动？
// 用 collectSide 算每个英雄"被动/羁绊后、技能前"的战力（effF/effI 中点），
// 与真值 bySlot 比对，得到成长系数。看它是否按品质/uc 统一。
const fs = require('fs')
const path = require('path')
const Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const cp = path.join(__dirname, '..', 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const ROOT = path.join(__dirname, '..')
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,collectSide,computeSide,resetUnits,formationCode,rankPctOf}', LP)
const L = m.exports

const noToIdx = {}
L.withSlotNo(L.makeSlots()).forEach((s) => { noToIdx[s.no] = s.idx })
const PET_MIN = L.formationCode.PET_MIN
function slotsFromLineup(lineup) {
  const slots = L.makeSlots()
  Object.keys(lineup).forEach((k) => {
    const n = Number(k), hid = lineup[k]
    if (!hid) return
    const idx = noToIdx[n]
    if (idx === undefined) return
    if (hid >= PET_MIN) { const p = L.petsData.filter(x => x.id === hid)[0]; if (p) slots[idx] = { ...slots[idx], unit: L.petCard(p) } }
    else { const h = L.heroesMap[hid]; if (h) slots[idx] = { ...slots[idx], unit: L.heroCard(h) } }
  })
  return slots
}

// 算某侧每个英雄的"被动羁绊后进场战力" (f0/i0 口径)
function entryPowerOf(slots) {
  const col = L.collectSide(slots, 110, 0, false)
  const res = L.computeSide(col, []) // 只算本方被动
  const out = {}
  res.units.forEach((u) => {
    if (u.kind !== 'hero') return
    const no = (u.slotIdx % 6) * 3 + ({ front: 0, mid: 1, back: 2 }[u.row] || 0) + 1
    const f0 = (u.effFmin + u.effFmax) / 2
    const i0 = (u.effImin + u.effImax) / 2
    out[no] = { f: Math.max(0, f0), i: Math.max(0, i0), name: u.name, id: u.id }
  })
  return out
}

const truth = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures/replay_truth.json'), 'utf8'))
const samples = []
for (const t of truth) {
  for (const [side, key] of [['attack', 'attack'], ['defense', 'defense']]) {
    const slots = slotsFromLineup(t[key].lineup)
    const entry = entryPowerOf(slots)
    const bySlot = t[key].bySlot
    Object.keys(entry).forEach((no) => {
      const e = entry[no], b = bySlot[no]
      if (!b || !b.heroId || b.heroId >= PET_MIN) return
      if (e.f > 3 && b.force > 3) samples.push({ ratioF: b.force / e.f, name: e.name, id: e.id, q: L.heroesMap[e.id] ? L.heroesMap[e.id].quality : null, uc: L.heroesMap[e.id] ? L.heroesMap[e.id].uc : null, base: e.f, tf: b.force, frame: t.frame })
    })
  }
}
// 统计成长系数分布
const byQ = {}
samples.forEach((s) => { (byQ[s.q] = byQ[s.q] || []).push(s.ratioF) })
console.log('=== 成长系数 = 真值进场 / 模拟器(1级+羁绊被动后) ===')
console.log('样本数', samples.length)
for (const q of Object.keys(byQ).sort()) {
  const a = byQ[q].sort((x, y) => x - y)
  console.log(' 品质%s n=%d min%.2f 中位%.2f max%.2f 平均%.2f'%(q, a.length, a[0], a[a.length >> 1], a[a.length - 1], a.reduce((x, y) => x + y, 0) / a.length))
}
const all = samples.map(s => s.ratioF).sort((x, y) => x - y)
console.log(' 全体 min%.2f 中位%.2f max%.2f'%(all[0], all[all.length >> 1], all[all.length - 1]))
console.log('\n样例(前12):')
samples.slice(0, 12).forEach(s => console.log('  %s q%s base%.0f→真值%.0f 系数%.2f'%(s.name, s.q, s.base, s.tf, s.ratioF)))
