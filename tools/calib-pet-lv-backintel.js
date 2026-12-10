// 标定：神兽等级档位对「军师技判定点后排智力」的影响
// 真值 = 回放 skill_intelligence 累计（阵营技后/军师技前）；模拟 = battleSim 后排 curIntel 之和
// 扫 petLv = 1/30/60/90/110，看哪个档位整体最贴真值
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
function backSkillI(flow) {
  const cur = {}
  for (let i = 0; i < 18; i++) cur[i + 1] = flow.preparePower[i] ? flow.preparePower[i].iQ : 0
  const apply = (sp) => {
    for (const rd of Object.keys(sp || {}).sort((a, b) => +a - +b)) for (const ent of Object.values(sp[rd] || {})) {
      if (!ent || !ent.targetsNew) continue
      for (const bs of Object.values(ent.targetsNew)) {
        if (!bs) continue
        for (const [k, v] of Object.entries(bs)) { const n = +k; if (n > 0 && v && typeof v === 'object') cur[n] = v.iQ || 0 }
      }
    }
  }
  apply(flow.skillPower); apply(flow.eraSkillPower)
  let s = 0
  for (const n of BACKS) s += Math.round(cur[n] || 0)
  return s
}
const battles = data.filter((r) => r.attackFlow && r.attackFlow.finalPower && r.attacker && r.attacker.lineup && r.defender && r.defender.lineup)
const levels = (process.env.LVS || '1,30,60,90,110').split(',').map(Number)
const N = +(process.env.N || 8)
for (const lv of levels) {
  let errA = 0, errD = 0, n = 0
  const details = []
  for (const r of battles) {
    const bs = L.buildBattleSides(slots(r.attacker.lineup), slots(r.defender.lineup), lv, lv, 0, 0)
    const prep = (s) => SIM.prepare(Object.assign({}, s, { skills: s.skills.filter((x) => x.phase !== 'scheme') }))
    const pA = prep(bs.ours), pB = prep(bs.enemy)
    let a = 0, d = 0
    for (let i = 0; i < N; i++) { const res = SIM.runOnce(pA, pB, { skipScheme: true }); if (res.backI) { a += res.backI.ours; d += res.backI.enemy } }
    a /= N; d /= N
    const tA = backSkillI(r.attackFlow), tD = backSkillI(r.defenseFlow)
    if (!tA || !tD) continue
    errA += Math.abs(a / tA - 1); errD += Math.abs(d / tD - 1); n++
    details.push({ f: r._frame, eA: a / tA - 1, eD: d / tD - 1 })
  }
  console.log('petLv=' + String(lv).padStart(3), 'n=' + n, '平均绝对误差 攻', (errA / n * 100).toFixed(1) + '%', '守', (errD / n * 100).toFixed(1) + '%', '合计', ((errA + errD) / (2 * n) * 100).toFixed(1) + '%')
  if (process.env.V) details.forEach((x) => console.log('   f' + x.f, '攻' + (x.eA * 100).toFixed(1) + '%', '守' + (x.eD * 100).toFixed(1) + '%'))
}
