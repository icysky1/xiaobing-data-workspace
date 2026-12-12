// 全量神兽诊断：所有回放中每种神兽的进场态(f0/i0) vs 真值preparePower，按兽种汇总误差
// 用法: node tools/diag-pet-all.js
const fs = require('fs'), path = require('path'), Module = require('module')
global.Page = () => {}; global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = path.join(__dirname, '..')
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}', LP)
const L = m.exports
const SIM = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const CAP = path.join(__dirname, 'captures')
const files = ['replay_battles_1210b.json', 'replay_battles_1211.json', 'replay_battles_1211_full.json', 'replay_battles_1211c.json', 'replay_battles.json']
const pmap = {}; L.petsData.forEach(p => pmap[p.id] = p.name)
const noToIdx = {}; L.withSlotNo(L.makeSlots()).forEach(s => { noToIdx[s.no] = s.idx })
function slotsOf(lineup) {
  const ss = L.makeSlots()
  Object.keys(lineup).forEach(k => {
    const n = +k, h = lineup[k]; if (!h) return
    const idx = noToIdx[n]; if (idx === undefined) return
    if (h >= L.formationCode.PET_MIN) { const p = L.petsData.filter(x => x.id === h)[0]; if (p) ss[idx] = { ...ss[idx], unit: L.petCard(p) } }
    else { const hr = L.heroesMap[h]; if (hr) ss[idx] = { ...ss[idx], unit: L.heroCard(hr) } }
  })
  return ss
}
const seenRid = new Set()
const stat = {} // name -> {fErr:[], iErr:[], fTrue:[], fSim:[], rows:{}}
for (const f of files) {
  let data; try { data = JSON.parse(fs.readFileSync(path.join(CAP, f), 'utf8')) } catch (e) { continue }
  for (const r of data) {
    if (!r.attacker || !r.attacker.lineup || !r.attackFlow || !r.attackFlow.preparePower) continue
    if (r.reportId && seenRid.has(r.reportId)) continue
    if (r.reportId) seenRid.add(r.reportId)
    let bs
    try { bs = L.buildBattleSides(slotsOf(r.attacker.lineup), slotsOf(r.defender.lineup), 110, 110, 0, 0) } catch (e) { continue }
    const res = SIM.runOnce(bs.ours, bs.enemy, { debug: 1, roll: 0, solo: false, instant: false })
    for (const isOurs of [true, false]) {
      const flow = isOurs ? r.attackFlow : r.defenseFlow
      const lineup = isOurs ? r.attacker.lineup : r.defender.lineup
      const units = isOurs ? res.units.ours : res.units.enemy
      for (const n of Object.keys(lineup)) {
        const id = lineup[n]
        if (id < L.formationCode.PET_MIN) continue
        const u = units.find(x => x.slot === +n); if (!u) continue
        const tp = flow.preparePower[+n - 1]; if (!tp) continue
        const name = pmap[id] || ('?' + id)
        const s = stat[name] || (stat[name] = { fErr: [], iErr: [], fTrue: [], fSim: [], rows: {}, samples: [] })
        const ef = tp.force > 100 ? (u.f0 - tp.force) / tp.force * 100 : null
        const ei = tp.iQ > 100 ? (u.i0 - tp.iQ) / tp.iQ * 100 : null
        if (ef !== null) { s.fErr.push(ef); s.fTrue.push(tp.force); s.fSim.push(u.f0); s.rows[u.row] = (s.rows[u.row] || 0) + 1 }
        if (ei !== null) s.iErr.push(ei)
        s.samples.push({ t: r._time, rid: r.reportId, side: isOurs ? '攻' : '守', slot: n, row: u.row, sim: u.f0 + '/' + u.i0, truth: tp.force.toFixed(0) + '/' + tp.iQ.toFixed(0), ef: ef === null ? '-' : ef.toFixed(0) + '%', ei: ei === null ? '-' : ei.toFixed(0) + '%', file: f })
      }
    }
  }
}
function med(a) { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1] }
console.log('去重后战斗数', seenRid.size, ' 神兽种类', Object.keys(stat).length)
console.log('='.repeat(110))
console.log('兽种      场次  排分布          进场武力误差(中位/平均绝对)   进场智力误差(中位/平均绝对)')
for (const [name, s] of Object.entries(stat).sort((a, b) => b[1].fErr.length - a[1].fErr.length)) {
  const fa = s.fErr.map(Math.abs), ia = s.iErr.map(Math.abs)
  const fBias = s.fErr.reduce((a, b) => a + b, 0) / s.fErr.length
  const iBias = s.iErr.reduce((a, b) => a + b, 0) / s.iErr.length
  const fAvg = fa.reduce((a, b) => a + b, 0) / fa.length
  const iAvg = ia.reduce((a, b) => a + b, 0) / ia.length
  const rows = Object.entries(s.rows).map(([k, v]) => k + '×' + v).join(',')
  console.log(name.padEnd(9), String(s.fErr.length).padStart(4), rows.padEnd(16),
    ('偏' + (fBias >= 0 ? '+' : '') + fBias.toFixed(0) + '% 中' + med(s.fErr).toFixed(0) + '% 绝' + fAvg.toFixed(0) + '%').padEnd(30),
    '偏' + (iBias >= 0 ? '+' : '') + iBias.toFixed(0) + '% 中' + med(s.iErr).toFixed(0) + '% 绝' + iAvg.toFixed(0) + '%')
}
console.log('='.repeat(110))
if (process.argv[2] === '--detail') {
  for (const [name, s] of Object.entries(stat).sort((a, b) => b[1].fErr.length - a[1].fErr.length)) {
    console.log('\n### ' + name + ' (' + s.fErr.length + ' 场)')
    for (const x of s.samples) console.log('  ' + x.t + ' ' + x.side + '号' + x.slot + ' ' + x.row + ' 模拟' + x.sim + ' 真值' + x.truth + ' ΔF' + x.ef + ' ΔI' + x.ei + ' [' + x.file + ']')
  }
}
