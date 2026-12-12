// 验证 basePowerOf 是否计入阵营加成：含阵营 vs 不含阵营，两种与真值 power 的贴合度
// 同时对比口径：真值 power 究竟更接近「Σ(F+I)」还是「三排加权」
const fs = require('fs')
const path = require('path')
const Module = require('module')
const ROOT = process.cwd()
global.Page = () => {}; global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }; global.getApp = () => ({ globalData: { publicConfig: {} } })
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js'); const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,collectSide,computeSide,basePowerOf,resetUnits,formationCode}', LP)
const L = m.exports
const PET_MIN = L.formationCode.PET_MIN
const noToIdx = {}; L.withSlotNo(L.makeSlots()).forEach(s => { noToIdx[s.no] = s.idx })
function slotsOf(lineup) {
  const s = L.makeSlots()
  Object.keys(lineup || {}).forEach(k => { const hid = lineup[k]; if (!hid) return; const idx = noToIdx[+k]; if (idx === undefined) return
    if (hid >= PET_MIN) { const p = L.petsData.filter(x => x.id === hid)[0]; if (p) s[idx] = { ...s[idx], unit: L.petCard(p) } }
    else { const h = L.heroesMap[hid]; if (h) s[idx] = { ...s[idx], unit: L.heroCard(h) } } })
  return s
}
function walk(d, out) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else if (/^replay_battles.*\.json$/.test(e.name)) out.push(p) } }
const files = []; walk(path.join(ROOT, 'tools/captures'), files)
const byRid = {}
for (const f of files) for (const r of JSON.parse(fs.readFileSync(f, 'utf8'))) {
  const rid = String(r.reportId); const flow = r.attackFlow || (r.detail && r.detail.attackFlow); if (!flow) continue
  if (!byRid[rid]) byRid[rid] = { r, flow, dflow: r.defenseFlow || (r.detail && r.detail.defenseFlow) }
}
const cmp = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/captures/final_range_61.json'), 'utf8'))
const lvOf = {}; cmp.records.forEach(x => { lvOf[String(x.rid)] = { lvA: x.lvA || 1, lvD: x.lvD || 1 } })

const FRONT = [1, 4, 7, 10, 13, 16], MID = [2, 5, 8, 11, 14, 17]
function realSplit(pp) {
  let sum = 0, w = 0
  ;(pp || []).forEach((e, i) => { if (!e) return; const n = i + 1; const F = e.force || 0, I = e.iQ || 0; sum += F + I
    if (FRONT.includes(n)) w += F * 1.5; else if (MID.includes(n)) w += F + I; else w += I })
  return { sum, w }
}
// 计算某 col 的两种口径：三排加权 / Σ(F+I)，可指定 effects 过滤
function both(col, keepEra) {
  const saved = col.effects
  col.effects = saved.filter(e => e.forceTargets || (keepEra && e.src === '阵营效果'))
  L.resetUnits(col.units)
  const r = L.computeSide(col, [])
  // 从 units 的生效值反推 Σ(F+I) 与三排加权
  let sum = 0, w = 0
  col.units.forEach(u => {
    const F = (u.effFmin + u.effFmax) / 2, I = (u.effImin + u.effImax) / 2
    sum += F + I
    if (u.row === 'front') w += F * 1.5; else if (u.row === 'mid') w += F + I; else w += I
  })
  col.effects = saved
  L.resetUnits(col.units)
  return { w, sum, total: (r.total.min + r.total.max) / 2, nEra: saved.filter(e => e.src === '阵营效果').length, nAll: saved.length }
}

const rows = []
for (const [rid, rec] of Object.entries(byRid)) {
  const fr = rec.r._frame
  for (const side of ['A', 'D']) {
    const lu = side === 'A' ? (rec.r.attacker && rec.r.attacker.lineup) : (rec.r.defender && rec.r.defender.lineup)
    const flow = side === 'A' ? rec.flow : rec.dflow
    if (!flow || !flow.power) continue
    const lv = lvOf[String(rid)] || { lvA: 1, lvD: 1 }
    const col = L.collectSide(slotsOf(lu || {}), side === 'A' ? lv.lvA : lv.lvD, 0, false)
    const withEra = both(col, true)
    const noEra = both(col, false)
    const rs = realSplit(flow.preparePower)
    rows.push({ f: fr, side, truth: flow.power, realSum: rs.sum, realW: rs.w,
      wEra: withEra.w, wNo: noEra.w, sEra: withEra.sum, sNo: noEra.sum, nEra: withEra.nEra })
  }
}
const stat = (arr) => { const b = [...arr].sort((x, y) => x - y); const q = p => b[Math.min(b.length - 1, Math.floor(b.length * p))]
  const avg = b.reduce((x, y) => x + y, 0) / b.length
  return `avg ${avg.toFixed(3)} p10 ${q(.1).toFixed(3)} p50 ${q(.5).toFixed(3)} p90 ${q(.9).toFixed(3)}` }
const R = {
  '真值power / 真值Σ(F+I)': rows.map(r => r.truth / r.realSum),
  '真值power / 真值三排加权': rows.map(r => r.truth / r.realW),
  '我方含阵营(加权) / 真值power': rows.map(r => r.wEra / r.truth),
  '我方不含阵营(加权) / 真值power': rows.map(r => r.wNo / r.truth),
  '我方含阵营Σ(F+I) / 真值power': rows.map(r => r.sEra / r.truth),
  '含阵营/不含阵营 (加权)': rows.map(r => r.wEra / r.wNo),
}
console.log('样本侧数:', rows.length, ' 有阵营效果的侧数:', rows.filter(r => r.nEra > 0).length)
for (const k in R) console.log(k.padEnd(30), stat(R[k]))
// 只取含阵营的侧，看含/不含哪个更贴近真值
const eraRows = rows.filter(r => r.nEra > 0)
const err = a => a.reduce((s, v) => s + Math.abs(v - 1), 0) / a.length
console.log('\n[仅含阵营的 ' + eraRows.length + ' 侧] 与真值平均绝对偏差(越接近0越好)')
console.log('  含阵营(加权):', err(eraRows.map(r => r.wEra / r.truth)).toFixed(3))
console.log('  不含阵营(加权):', err(eraRows.map(r => r.wNo / r.truth)).toFixed(3))
console.log('  真值/我方含阵营 加权比 方差:', Math.sqrt(eraRows.map(r => r.wEra / r.truth - 1).reduce((s, v) => s + v * v, 0) / eraRows.length).toFixed(3))
console.log('\n样例(f305/f1061/f155):')
rows.filter(r => ['305', '1061', '155', '114'].includes(String(r.f))).forEach(r => {
  console.log(`f${String(r.f).padEnd(5)}${r.side} 真值${String(Math.round(r.truth)).padStart(6)} 我方含阵营${String(Math.round(r.wEra)).padStart(6)} 不含${String(Math.round(r.wNo)).padStart(6)} 阵营效果${r.nEra}条 真值Σ${Math.round(r.realSum)}`)
})
fs.writeFileSync(path.join(ROOT, 'tools/captures/_basepower_era.json'), JSON.stringify(rows, null, 2))
