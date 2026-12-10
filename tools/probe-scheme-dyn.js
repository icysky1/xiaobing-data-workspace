// 军师技判定：动态探针 vs 回放真值
//   真值口径 = 客户端 getBackBattleNum：后排(3,6,9,12,15,18) skill_intelligence 之和，阵营技后/军师技前
//   模拟器口径 = battleSim 在「阵容技后、军师技前」取后排 curIntel 之和（runOnce 内 probe）
// 输出：每场 真值比 / 模拟比中位与分位 / 档位是否一致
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

const CAP = path.join(__dirname, 'captures')
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles_1210b.json'), 'utf8'))
const LVMAP = { 190001: 1, 190002: 2, 190003: 3, 190004: 4, 190005: 5, 190006: 6, 190007: 7, 190008: 8 }
const BACKS = [3, 6, 9, 12, 15, 18]
const noToIdx = {}; L.withSlotNo(L.makeSlots()).forEach((s) => { noToIdx[s.no] = s.idx })

function slots(lineup) {
  const ss = L.makeSlots()
  Object.keys(lineup).forEach((k) => {
    const n = +k, h = lineup[k]
    if (!h) return
    const idx = noToIdx[n]
    if (idx === undefined) return
    if (h >= L.formationCode.PET_MIN) {
      const p = L.petsData.filter((x) => x.id === h)[0]
      if (p) ss[idx] = { ...ss[idx], unit: L.petCard(p) }
    } else {
      const hr = L.heroesMap[h]
      if (hr) ss[idx] = { ...ss[idx], unit: L.heroCard(hr) }
    }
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
        for (const [k, v] of Object.entries(bs)) { const n = +k; if (n > 0 && cur[n] != null && v && typeof v === 'object') cur[n] = v.iQ || 0 }
      }
    }
  }
  apply(flow.skillPower); apply(flow.eraSkillPower) // 军师技前
  let s = 0
  for (const n of BACKS) s += Math.round(cur[n] || 0)
  return s
}
const tierOf = (r) => { const p = r * 1000; return p >= 833 ? 1 : p >= 714 ? 2 : p >= 526 ? 3 : p >= 400 ? 4 : p >= 333 ? 5 : p >= 250 ? 6 : p >= 200 ? 7 : 8 }
const ratioOf = (a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b); return hi > 0 ? lo / hi : 0 }
const N = +(process.env.N || 60)
const PETLV = +(process.env.PETLV || 110)

let sumHit = 0, sumCov = 0, total = 0, sumRunHit = 0
const rows = []
for (const r of data) {
  if (!r.attackFlow || !r.attackFlow.finalPower || !r.attacker || !r.defender) continue
  if (!r.attacker.lineup || !r.defender.lineup) continue
  let lv = 0
  const asp = r.attackFlow.schemePower, dsp = r.defenseFlow.schemePower
  if (asp && Object.keys(asp).length) lv = LVMAP[Object.values(asp)[0].skillId]
  else if (dsp && Object.keys(dsp).length) lv = LVMAP[Object.values(dsp)[0].skillId]
  if (!lv) continue
  total++
  const tA = backSkillI(r.attackFlow), tD = backSkillI(r.defenseFlow)
  const truthRatio = ratioOf(tA, tD)
  // 模拟器：buildBattleSides 后去掉已静态定档的 scheme 报文，纯跑前四阶段
  const bs = L.buildBattleSides(slots(r.attacker.lineup), slots(r.defender.lineup), PETLV, PETLV, 0, 0)
  const ours = Object.assign({}, bs.ours, { skills: bs.ours.skills.filter((s) => s.phase !== 'scheme') })
  const enemy = Object.assign({}, bs.enemy, { skills: bs.enemy.skills.filter((s) => s.phase !== 'scheme') })
  const pA = SIM.prepare(ours), pB = SIM.prepare(enemy)
  const ratios = []
  const bA = [], bD = []
  let tierHit = 0
  for (let i = 0; i < N; i++) {
    const res = SIM.runOnce(pA, pB, { skipScheme: true })
    if (!res.backI) continue
    bA.push(res.backI.ours); bD.push(res.backI.enemy)
    const rr = ratioOf(res.backI.ours, res.backI.enemy)
    ratios.push(rr)
    if (tierOf(rr) === lv) tierHit++
  }
  ratios.sort((a, b) => a - b)
  const med = ratios[Math.floor(ratios.length / 2)] || 0
  const p10 = ratios[Math.floor(ratios.length * 0.1)] || 0
  const p90 = ratios[Math.floor(ratios.length * 0.9)] || 0
  const simLv = tierOf(med)
  const cov = lv >= tierOf(p90) && lv <= tierOf(p10) // 档位区间是否覆盖真值（档位随比而降）
  const ok = simLv === lv
  if (ok) sumHit++
  if (cov) sumCov++
  sumRunHit += tierHit / N
  rows.push({ f: r._frame, runHit: (tierHit / N * 100).toFixed(0), lv, tA, tD, truth: (truthRatio * 1000).toFixed(0), m: (med * 1000).toFixed(0), p10: (p10 * 1000).toFixed(0), p90: (p90 * 1000).toFixed(0), simLv, ok, cov, simA: Math.round(bA.reduce((a, b) => a + b, 0) / (bA.length || 1)), simD: Math.round(bD.reduce((a, b) => a + b, 0) / (bD.length || 1)) })
}
console.log('总场次', total, ' 档位中位命中', sumHit + '/' + total, ' 区间覆盖', sumCov + '/' + total, ' 逐场逐局档位命中率', (sumRunHit / total * 100).toFixed(1) + '%')
console.log('frame 真档 真后排(攻/守) 真比‰ 模拟中位‰ [p10,p90] 模拟档 命中 覆盖  模拟后排(攻/守)')
rows.forEach((x) => console.log(
  ('f' + x.f).padEnd(7), ('L' + x.lv).padEnd(4), (x.tA + '/' + x.tD).padEnd(12), String(x.truth).padStart(5),
  String(x.m).padStart(5), '[' + x.p10 + ',' + x.p90 + ']', ('L' + x.simLv).padEnd(4),
  x.ok ? '✓' : '✗', x.cov ? '✓' : '✗', (x.runHit + '%').padStart(5), '  ', x.simA + '/' + x.simD
))
