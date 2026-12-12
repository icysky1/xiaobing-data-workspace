// 逐号位参数化诊断：进场态(f0/i0) vs 真值preparePower；技能后(f0+addF) vs 真值累积
// 用法: node tools/diag-unit-mid.js <frame> [ours|enemy]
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
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles_1210b.json'), 'utf8'))
const byFrame = {}; data.forEach(r => byFrame[r._frame] = r)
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
function initCur(flow) {
  const cur = {}
  for (let i = 0; i < 18; i++) { const p = flow.preparePower[i]; cur[i + 1] = { f: p ? p.force : 0, i: p ? p.iQ : 0 } }
  return cur
}
function applyStage(cur, sp) {
  if (!sp) return
  for (const rd of Object.keys(sp).sort((a, b) => +a - +b)) {
    const ents = Array.isArray(sp[rd]) ? sp[rd] : [sp[rd]]
    for (const ent of ents) for (const caster of Object.keys(ent.targetsNew || {})) for (const s of Object.keys(ent.targetsNew[caster])) {
      const n = +s; if (n > 0 && cur[n]) { const v = ent.targetsNew[caster][s]; cur[n] = { f: v.force || 0, i: v.iQ || 0 } }
    }
  }
}
const frame = +(process.argv[2] || 47)
const side = process.argv[3] || 'ours'
const r = byFrame[frame]
if (!r) { console.log('frame not found'); process.exit(1) }
const bs = L.buildBattleSides(slotsOf(r.attacker.lineup), slotsOf(r.defender.lineup), 110, 110, 0, 0)
// 用 debug 跑，solo=false（单挑会腰斩干扰增量对比），roll=0
const res = SIM.runOnce(bs.ours, bs.enemy, { debug: 1, roll: 0, solo: false, instant: false })
const isOurs = side === 'ours'
const flow = isOurs ? r.attackFlow : r.defenseFlow
const lineup = isOurs ? r.attacker.lineup : r.defender.lineup
const units = isOurs ? res.units.ours : res.units.enemy
const cur = initCur(flow)
const prep = JSON.parse(JSON.stringify(cur))
applyStage(cur, flow.skillPower); applyStage(cur, flow.eraSkillPower)
console.log(`=== f${frame} ${side}  lineup单位数=${Object.keys(lineup).length} ===`)
console.log('号 英雄          排 | 进场真值F/I    模拟f0/i0      差F/差I     | 技能后真值F/I  模拟f0+addF/i0+addI  差F/差I')
for (let n = 1; n <= 18; n++) {
  const hid = lineup[n]; if (!hid) continue
  const u = units.find(x => x.slot === n); if (!u) continue
  const p = prep[n], t = cur[n]
  const simF0 = u.f0, simI0 = u.i0
  const simF1 = u.f0 + (u.addF || 0), simI1 = u.i0 + (u.addI || 0)
  console.log(String(n).padStart(2), String(u.name).slice(0, 10).padEnd(11), u.row.slice(0, 2).padEnd(2), '|',
    `${p.f.toFixed(0)}/${p.i.toFixed(0)}`.padEnd(13), `${simF0}/${simI0}`.padEnd(13), `${(simF0 - p.f).toFixed(0)}/${(simI0 - p.i).toFixed(0)}`.padEnd(10), '|',
    `${t.f.toFixed(0)}/${t.i.toFixed(0)}`.padEnd(13), `${simF1}/${simI1}`.padEnd(17), `${(simF1 - t.f).toFixed(0)}/${(simI1 - t.i).toFixed(0)}`)
}
