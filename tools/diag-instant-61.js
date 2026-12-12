// 诊断：真值 flow.power（基础战力，不含技能含羁绊）比值 vs 模拟器 sides.power 比值 vs 是否触发秒杀
// 用法: node tools/diag-instant-61.js
const fs = require('fs')
const path = require('path')
const Module = require('module')

const ROOT = process.cwd()
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm

const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))
const PET_MIN = L.formationCode.PET_MIN
const noToIdx = {}
L.withSlotNo(L.makeSlots()).forEach(s => { noToIdx[s.no] = s.idx })

function slotsOf(lineup) {
  const s = L.makeSlots()
  Object.keys(lineup || {}).forEach(k => {
    const hid = lineup[k]; if (!hid) return
    const idx = noToIdx[+k]; if (idx === undefined) return
    if (hid >= PET_MIN) { const p = L.petsData.filter(x => x.id === hid)[0]; if (p) s[idx] = { ...s[idx], unit: L.petCard(p) } }
    else { const h = L.heroesMap[hid]; if (h) s[idx] = { ...s[idx], unit: L.heroCard(h) } }
  })
  return s
}

// 收集去重
function walk(d, out) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else if (/^replay_battles.*\.json$/.test(e.name)) out.push(p) } }
const files = []; walk(path.join(ROOT, 'tools/captures'), files)
const byRid = {}
for (const f of files) {
  for (const r of JSON.parse(fs.readFileSync(f, 'utf8'))) {
    const rid = String(r.reportId)
    const flow = r.attackFlow || (r.detail && r.detail.attackFlow)
    if (!flow) continue
    if (!byRid[rid]) byRid[rid] = { r, flow, dflow: r.defenseFlow || (r.detail && r.detail.defenseFlow) }
  }
}

// 各场基础战力比（真值 flow.power）
const rows = []
for (const { r, flow, dflow } of Object.values(byRid)) {
  const pa = flow.power, pd = dflow.power
  if (!pa || !pd) continue
  const ratio = Math.min(pa, pd) / Math.max(pa, pd)
  const oLu = (r.attacker && r.attacker.lineup) || {}, dLu = (r.defender && r.defender.lineup) || {}
  const oN = Object.values(oLu).filter(Boolean).length, dN = Object.values(dLu).filter(Boolean).length
  rows.push({ f: r._frame, pa, pd, ratio, oN, dN, nMin: Math.min(oN, dN) })
}
rows.sort((a, b) => a.ratio - b.ratio)
console.log('真值基础战力比（弱/强）最低的 15 场（≤0.5 应秒杀）:')
console.log('帧      攻power    守power   弱/强   攻人数 守人数')
for (const x of rows.slice(0, 15)) {
  console.log(`f${String(x.f).padEnd(6)} ${String(Math.round(x.pa)).padStart(8)} ${String(Math.round(x.pd)).padStart(9)}  ${x.ratio.toFixed(3)}  ${String(x.oN).padStart(3)}  ${String(x.dN).padStart(3)}`)
}
const nKill = rows.filter(x => x.ratio <= 0.5).length
console.log(`\n真值基础战力比 ≤0.5 的场次: ${nKill} / ${rows.length}`)

// 对真值判定秒杀的场，看模拟器 sides.power 比值与是否 instantKill
console.log('\n=== 真值应秒杀(≤0.5)的场：真值 vs 模拟器基础战力比 + 是否触发 ===')
for (const x of rows.filter(r => r.ratio <= 0.5)) {
  const rec = Object.values(byRid).find(z => z.r._frame === x.f)
  const oSlots = slotsOf((rec.r.attacker && rec.r.attacker.lineup) || {})
  const eSlots = slotsOf((rec.r.defender && rec.r.defender.lineup) || {})
  // 神兽等级按 preparePower 反解太慢，这里统一 1 级先看 power 口径
  const sides = L.buildBattleSides(oSlots, eSlots, 1, 1, 0, 0)
  const spo = sides.ours.power, spe = sides.enemy.power
  const sratio = Math.min(spo, spe) / Math.max(spo, spe)
  const res = battle.runOnce(sides.ours, sides.enemy, { roll: 0, noise: 0, debug: 1 })
  console.log(`f${String(x.f).padEnd(6)} 真值比 ${x.ratio.toFixed(3)} | 模拟power 攻${Math.round(spo)} 守${Math.round(spe)} 比 ${sratio.toFixed(3)} | instantKill=${res.instantKill} winner=${res.winner} 人数 ${x.oN}/${x.dN}`)
}
