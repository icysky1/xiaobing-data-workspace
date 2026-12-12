// 检验：真值 power 与"我方阵营+羁绊后的 Σ(F+I)"的差额，是否正好等于神兽的口径差
// 对照组：无神兽的侧（纯英雄）差额应接近 0
const fs = require('fs')
const path = require('path')
const Module = require('module')
const ROOT = process.cwd()
global.Page = () => {}; global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }; global.getApp = () => ({ globalData: { publicConfig: {} } })
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js'); const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,collectSide,computeSide,resetUnits,formationCode}', LP)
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
const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/captures/_basepower_era.json'), 'utf8'))
// 补：我方 pet 的进场 F+I 与 神兽是否在场
const cmp = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/captures/final_range_61.json'), 'utf8'))
const lvOf = {}; cmp.records.forEach(x => { lvOf[String(x.rid)] = { lvA: x.lvA || 1, lvD: x.lvD || 1 } })
const out = []
for (const [rid, rec] of Object.entries(byRid)) {
  const fr = rec.r._frame
  for (const side of ['A', 'D']) {
    const lu = side === 'A' ? (rec.r.attacker && rec.r.attacker.lineup) : (rec.r.defender && rec.r.defender.lineup)
    const flow = side === 'A' ? rec.flow : rec.dflow
    if (!flow || !flow.power) continue
    const lv = lvOf[String(rid)] || { lvA: 1, lvD: 1 }
    const col = L.collectSide(slotsOf(lu || {}), side === 'A' ? lv.lvA : lv.lvD, 0, false)
    const saved = col.effects
    col.effects = saved.filter(e => e.forceTargets || e.src === '阵营效果')
    L.resetUnits(col.units); L.computeSide(col, [])
    let sum = 0, petSum = 0
    col.units.forEach(u => { const F = (u.effFmin + u.effFmax) / 2, I = (u.effImin + u.effImax) / 2; sum += F + I; if (u.kind === 'pet') petSum += F + I })
    col.effects = saved; L.resetUnits(col.units)
    out.push({ f: fr, side, truth: flow.power, ours: sum, petSum, hasPet: petSum > 0,
      petPanel: flow.petPower || flow.petPanel || null,
      diff: flow.power - sum })
  }
}
const noPet = out.filter(r => !r.hasPet)
const pet = out.filter(r => r.hasPet)
const avg = a => a.reduce((x, y) => x + y, 0) / a.length
const stat = (a) => { const b = [...a].sort((x, y) => x - y); const q = p => b[Math.min(b.length - 1, Math.floor(b.length * p))]; return `avg ${avg(b).toFixed(3)} p10 ${q(.1).toFixed(3)} p50 ${q(.5).toFixed(3)} p90 ${q(.9).toFixed(3)}` }
console.log('侧数: 无兽', noPet.length, ' 有兽', pet.length)
console.log('\n[无神兽侧] 真值power / 我方Σ(F+I) :', stat(noPet.map(r => r.truth / r.ours)))
console.log('[有神兽侧] 真值power / 我方Σ(F+I) :', stat(pet.map(r => r.truth / r.ours)))
console.log('\n[有神兽侧] 差额(真值-我方Σ) / 神兽Σ :', stat(pet.map(r => r.diff / r.petSum)))
console.log('[有神兽侧] 差额(真值-我方Σ) 绝对值  :', stat(pet.map(r => r.diff)))
console.log('\n无神兽侧明细：')
noPet.forEach(r => console.log(`  f${String(r.f).padEnd(5)}${r.side} 真值${String(Math.round(r.truth)).padStart(6)} 我方Σ${String(Math.round(r.ours)).padStart(6)} 比${(r.truth / r.ours).toFixed(3)}`))
console.log('\n有神兽侧(前12)：')
pet.slice(0, 12).forEach(r => console.log(`  f${String(r.f).padEnd(5)}${r.side} 真值${String(Math.round(r.truth)).padStart(6)} 我方Σ${String(Math.round(r.ours)).padStart(6)} 兽Σ${String(Math.round(r.petSum)).padStart(5)} 差/兽Σ${(r.diff / r.petSum).toFixed(3)}`))
