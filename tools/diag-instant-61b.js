// 用每场真实反解的神兽等级，复核真值应秒杀场的模拟 power 比与是否触发
const fs = require('fs')
const path = require('path')
const Module = require('module')
const ROOT = process.cwd()
global.Page = () => {}; global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }; global.getApp = () => ({ globalData: { publicConfig: {} } })
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js'); const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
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

const rows = []
for (const [rid, rec] of Object.entries(byRid)) {
  const pa = rec.flow.power, pd = rec.dflow.power
  if (!pa || !pd) continue
  rows.push({ rid, f: rec.r._frame, pa, pd, ratio: Math.min(pa, pd) / Math.max(pa, pd) })
}
rows.sort((a, b) => a.ratio - b.ratio)
console.log('真值基础战力比 ≤0.55 的场（含临界）：用真实神兽等级复核')
console.log('帧     真值比   | 模拟power(真等级) 攻/守 比   instantKill  winner')
for (const x of rows.filter(r => r.ratio <= 0.55)) {
  const rec = byRid[x.rid]; const lv = lvOf[x.rid] || { lvA: 1, lvD: 1 }
  const oS = slotsOf((rec.r.attacker && rec.r.attacker.lineup) || {}), eS = slotsOf((rec.r.defender && rec.r.defender.lineup) || {})
  const sides = L.buildBattleSides(oS, eS, lv.lvA, lv.lvD, 0, 0)
  const spo = sides.ours.power, spe = sides.enemy.power
  const sratio = Math.min(spo, spe) / Math.max(spo, spe)
  const res = battle.runOnce(sides.ours, sides.enemy, { roll: 0, noise: 0, debug: 1 })
  const ok = (x.ratio <= 0.5) === !!res.instantKill ? '✓' : '✗'
  console.log(`f${String(x.f).padEnd(5)} ${x.ratio.toFixed(3)}  |  攻${String(Math.round(spo)).padStart(6)} 守${String(Math.round(spe)).padStart(6)} 比 ${sratio.toFixed(3)}  inst=${String(res.instantKill).padEnd(5)} win=${res.winner}  兽Lv ${lv.lvA}/${lv.lvD} ${ok}`)
}

// 全 61 场：模拟/真值 power 比值分布
const pr = []
for (const x of rows) {
  const rec = byRid[x.rid]; const lv = lvOf[x.rid] || { lvA: 1, lvD: 1 }
  const oS = slotsOf((rec.r.attacker && rec.r.attacker.lineup) || {}), eS = slotsOf((rec.r.defender && rec.r.defender.lineup) || {})
  const sides = L.buildBattleSides(oS, eS, lv.lvA, lv.lvD, 0, 0)
  pr.push(sides.ours.power / x.pa); pr.push(sides.enemy.power / x.pd)
}
pr.sort((a, b) => a - b)
const q = p => pr[Math.min(pr.length - 1, Math.floor(pr.length * p))]
const avg = pr.reduce((a, b) => a + b, 0) / pr.length
console.log(`\n全 ${pr.length} 侧 模拟power/真值power：平均 ${avg.toFixed(3)} 中位 ${q(0.5).toFixed(3)} p10 ${q(0.1).toFixed(3)} p90 ${q(0.9).toFixed(3)}`)
