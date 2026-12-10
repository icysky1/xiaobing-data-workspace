// 逐单位对账（某排）：真值(回放 skill/era 层) vs 模拟（阵容技后）
// 用法：node tools/diag-row-units.js 75 front ours
const fs = require('fs'), path = require('path'), Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = path.join(__dirname, '..')
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode,calcAll}', LP)
const L = m.exports
const SIM = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures/replay_battles_1210b.json'), 'utf8'))
const ROWSLOTS = { front: [1, 4, 7, 10, 13, 16], mid: [2, 5, 8, 11, 14, 17], back: [3, 6, 9, 12, 15, 18] }
const noToIdx = {}; L.withSlotNo(L.makeSlots()).forEach((s) => { noToIdx[s.no] = s.idx })
function slots(lineup) {
  const ss = L.makeSlots()
  Object.keys(lineup).forEach((k) => {
    const n = +k, h = lineup[k]
    if (!h) return
    const idx = noToIdx[n]; if (idx === undefined) return
    if (h >= L.formationCode.PET_MIN) { const p = L.petsData.filter((x) => x.id === h)[0]; if (p) ss[idx] = { ...ss[idx], unit: L.petCard(p) } }
    else { const hr = L.heroesMap[h]; if (hr) ss[idx] = { ...ss[idx], unit: L.heroCard(hr) } }
  })
  return ss
}
function layers(flow) {
  const cur = {}
  for (let i = 0; i < 18; i++) cur[i + 1] = flow.preparePower[i] ? { f: flow.preparePower[i].force, i: flow.preparePower[i].iQ } : { f: 0, i: 0 }
  const apply = (sp) => {
    for (const rd of Object.keys(sp || {}).sort((a, b) => +a - +b)) for (const ent of Object.values(sp[rd] || {})) {
      if (!ent || !ent.targetsNew) continue
      for (const bs of Object.values(ent.targetsNew)) {
        if (!bs) continue
        for (const [k, v] of Object.entries(bs)) { const n = +k; if (n > 0 && v && typeof v === 'object') cur[n] = { f: v.force, i: v.iQ } }
      }
    }
  }
  const entry = JSON.parse(JSON.stringify(cur))
  apply(flow.skillPower); apply(flow.eraSkillPower)
  return { entry, cur }
}
const frame = +process.argv[2], row = process.argv[3] || 'front', which = process.argv[4] === 'enemy' ? 'enemy' : 'ours'
const r = data.filter((x) => x._frame === frame)[0]
const bs = L.buildBattleSides(slots(r.attacker.lineup), slots(r.defender.lineup), 110, 110, 0, 0)
const side = bs[which]
const flow = which === 'ours' ? r.attackFlow : r.defenseFlow
const t = layers(flow)
const prep = SIM.prepare(Object.assign({}, side, { skills: side.skills.filter((s) => s.phase !== 'scheme') }))
const foe = SIM.prepare(Object.assign({}, bs[which === 'ours' ? 'enemy' : 'ours'], { skills: [] }))
const acc = {}
for (let i = 0; i < 6; i++) {
  SIM.runOnce(prep, foe, {
    skipScheme: true, solo: false, roll: 0,
    onPreScheme: (A) => A.units.forEach((u) => {
      if (u.row !== row) return
      acc[u.slot] = { name: u.name, kind: u.kind, f: SIM.curForce(u), i: SIM.curIntel(u), f0: u.f0, i0: u.i0, addF: u.addF, addI: u.addI }
    }),
  })
}
console.log('f' + frame, which === 'ours' ? '攻' : '守', row, '排（多场一致，roll=0/solo=off）')
let tf = 0, ti = 0, sf = 0, si = 0
ROWSLOTS[row].forEach((n) => {
  const a = acc[n]
  const tt = t.cur[n] || { f: 0, i: 0 }
  if (!a && !tt.f && !tt.i) return
  tf += tt.f; ti += tt.i
  if (a) { sf += a.f; si += a.i }
  console.log(String(n).padEnd(4), (a ? a.name : '-').padEnd(10), (a ? a.kind : '').padEnd(5),
    '真 武', String(Math.round(tt.f)).padStart(6), '智', String(Math.round(tt.i)).padStart(6),
    '| 模拟 武', String(Math.round(a ? a.f : 0)).padStart(6), '智', String(Math.round(a ? a.i : 0)).padStart(6),
    (a ? ' i0=' + Math.round(a.i0) + ' addI=' + Math.round(a.addI) : ''))
})
console.log('合计 真 武' + Math.round(tf) + ' 智' + Math.round(ti) + '  模拟 武' + Math.round(sf) + ' 智' + Math.round(si))
