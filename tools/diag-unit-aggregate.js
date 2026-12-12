// 全量号位级统计：把误差分解为「进场态」和「技能增量」两部分，按排/兵种统计系统偏置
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
const file = process.argv[2] || 'replay_battles_1210b.json'
const data = JSON.parse(fs.readFileSync(path.join(CAP, file), 'utf8'))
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
const stat = {} // key = row|kind|phase -> {errs:[],biasSum,absSum}
function add(key, e) { const s = stat[key] || (stat[key] = { errs: [] }); s.errs.push(e) }
const heroInc = {} // name -> [增量误差]
let nBattle = 0
for (const r of data) {
  if (!r.attackFlow || !r.attackFlow.finalPower || !r.attacker || !r.attacker.lineup) continue
  nBattle++
  const bs = L.buildBattleSides(slotsOf(r.attacker.lineup), slotsOf(r.defender.lineup), 110, 110, 0, 0)
  const res = SIM.runOnce(bs.ours, bs.enemy, { debug: 1, roll: 0, solo: false, instant: false })
  for (const isOurs of [true, false]) {
    const flow = isOurs ? r.attackFlow : r.defenseFlow
    const lineup = isOurs ? r.attacker.lineup : r.defender.lineup
    const units = isOurs ? res.units.ours : res.units.enemy
    const cur = initCur(flow); const prep = JSON.parse(JSON.stringify(cur))
    applyStage(cur, flow.skillPower); applyStage(cur, flow.eraSkillPower)
    for (let n = 1; n <= 18; n++) {
      if (!lineup[n]) continue
      const u = units.find(x => x.slot === n); if (!u) continue
      const p = prep[n], t = cur[n]
      const row = u.row, kind = u.kind || (lineup[n] >= L.formationCode.PET_MIN ? 'pet' : 'hero')
      // 进场态武力
      if (p.f > 100) add(row + '|' + kind + '|进场F', (u.f0 - p.f) / p.f * 100)
      if (p.i > 100) add(row + '|' + kind + '|进场I', (u.i0 - p.i) / p.i * 100)
      // 技能后（增量）
      const simF1 = u.f0 + (u.addF || 0), simI1 = u.i0 + (u.addI || 0)
      if (t.f > 100) { const e = (simF1 - t.f) / t.f * 100; add(row + '|' + kind + '|技能F', e); if (kind === 'hero') (heroInc[u.name] || (heroInc[u.name] = [])).push(e) }
      if (t.i > 100) add(row + '|' + kind + '|技能I', (simI1 - t.i) / t.i * 100)
    }
  }
}
console.log('文件', file, '场数', nBattle)
console.log('='.repeat(100))
console.log('key                        n    系统偏置   平均绝对  中位绝对')
const keys = Object.keys(stat).sort()
for (const k of keys) {
  const e = stat[k].errs; const abs = e.map(Math.abs).sort((a, b) => a - b)
  const bias = e.reduce((a, b) => a + b, 0) / e.length
  const avgAbs = abs.reduce((a, b) => a + b, 0) / abs.length
  console.log(k.padEnd(26), String(e.length).padStart(4), (bias >= 0 ? '+' : '') + bias.toFixed(1) + '%'.padEnd(8), '  ' + avgAbs.toFixed(1) + '%'.padEnd(9), abs[abs.length >> 1].toFixed(1) + '%')
}
console.log('\n=== 技能后武力增量误差 |偏置| 最大的英雄 (n>=3) ===')
const heroArr = Object.keys(heroInc).filter(k => heroInc[k].length >= 3).map(k => {
  const e = heroInc[k]; return { name: k, n: e.length, bias: e.reduce((a, b) => a + b, 0) / e.length, abs: e.reduce((a, b) => a + Math.abs(b), 0) / e.length }
}).sort((a, b) => b.abs - a.abs)
heroArr.slice(0, 15).forEach(h => console.log(String(h.name).slice(0, 12).padEnd(13), 'n=' + String(h.n).padStart(2), '偏置' + (h.bias >= 0 ? '+' : '') + h.bias.toFixed(1) + '%', '平均绝对' + h.abs.toFixed(1) + '%'))
