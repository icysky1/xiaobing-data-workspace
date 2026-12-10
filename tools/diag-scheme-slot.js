// 逐号位对账：军师技判定点（阵容技后）的后排智力
//   真值：回放 preparePower(进场) → skillPower → eraSkillPower 逐层覆盖后的 iQ
//   模拟：battleSim 在军师技前取 curIntel，逐号位对比，并打印该单位的构成
// 用法：node tools/diag-scheme-slot.js 155 411
const fs = require('fs'), path = require('path'), Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = path.join(__dirname, '..')
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}', LP)
const L = m.exports
const SIM = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures/replay_battles_1210b.json'), 'utf8'))
const BACKS = [3, 6, 9, 12, 15, 18]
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
function truthLayers(flow) {
  const l0 = {}, l1 = {}, l2 = {}
  for (let i = 0; i < 18; i++) l0[i + 1] = l1[i + 1] = l2[i + 1] = flow.preparePower[i] ? flow.preparePower[i].iQ : 0
  const apply = (sp, tgt) => {
    for (const rd of Object.keys(sp || {}).sort((a, b) => +a - +b)) for (const ent of Object.values(sp[rd] || {})) {
      if (!ent || !ent.targetsNew) continue
      for (const bs of Object.values(ent.targetsNew)) {
        if (!bs) continue
        for (const [k, v] of Object.entries(bs)) { const n = +k; if (n > 0 && tgt[n] != null && v && typeof v === 'object') tgt[n] = v.iQ || 0 }
      }
    }
  }
  apply(flow.skillPower, l1); apply(flow.eraSkillPower, l2)
  return { l0, l1, l2 }
}
const frames = process.argv.slice(2).map(Number)
for (const r of data) {
  if (frames.length && frames.indexOf(r._frame) < 0) continue
  if (!r.attackFlow || !r.attackFlow.finalPower) continue
  const bs = L.buildBattleSides(slots(r.attacker.lineup), slots(r.defender.lineup), 110, 110, 0, 0)
  const sides = { 攻: bs.ours, 守: bs.enemy }
  const flows = { 攻: r.attackFlow, 守: r.defenseFlow }
  console.log('\n===== f' + r._frame + ' =====')
  for (const key of ['攻', '守']) {
    const t = truthLayers(flows[key])
    const ours = Object.assign({}, sides[key], { skills: sides[key].skills.filter((s) => s.phase !== 'scheme') })
    const foe = Object.assign({}, sides[key === '攻' ? '守' : '攻'], { skills: sides[key === '攻' ? '守' : '攻'].skills.filter((s) => s.phase !== 'scheme') })
    const pA = SIM.prepare(ours), pB = SIM.prepare(foe)
    const acc = {}
    const N = 12
    for (let i = 0; i < N; i++) {
      SIM.runOnce(pA, pB, {
        skipScheme: true,
        onPreScheme: (A) => {
          A.units.forEach((u) => {
            if (u.row !== 'back') return
            acc[u.slot] = acc[u.slot] || []
            acc[u.slot].push({ v: SIM.curIntel(u), f0: u.f0, i0: u.i0, addI: u.addI, di: u.di, pi: u.pi, dim: u.dim, pim: u.pim, name: u.name })
          })
        },
      })
    }
    let ts = 0, ss = 0
    console.log('-- ' + key + '方 后排 --')
    console.log('号位  武将        真进场   真技能  真时代   | 模拟中位  i0      addI   di     pi     dim')
    BACKS.forEach((n) => {
      const arr = acc[n] || []
      const mid = arr.length ? arr.slice().sort((a, b) => a.v - b.v)[Math.floor(arr.length / 2)] : null
      ts += Math.round(t.l2[n] || 0)
      ss += mid ? Math.round(mid.v) : 0
      console.log(String(n).padEnd(5),
        (mid ? mid.name : '-').padEnd(11),
        String(Math.round(t.l0[n] || 0)).padStart(6),
        String(Math.round(t.l1[n] || 0)).padStart(7),
        String(Math.round(t.l2[n] || 0)).padStart(7),
        '|', String(mid ? Math.round(mid.v) : 0).padStart(8),
        String(mid ? Math.round(mid.i0) : 0).padStart(6),
        String(mid ? Math.round(mid.addI) : 0).padStart(7),
        String(mid ? mid.di : 0).padStart(6),
        String(mid ? Number(mid.pi).toFixed(2) : 0).padStart(6),
        String(mid ? Number(mid.dim).toFixed(2) : 0).padStart(6))
    })
    console.log('  合计 真', ts, ' 模拟', ss, ' 差', ((ss / ts - 1) * 100).toFixed(1) + '%')
  }
}
