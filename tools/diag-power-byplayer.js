// 按玩家分组检验 flow.power 的口径：是阵容三排加权，还是含玩家级累加项
const fs = require('fs'), path = require('path')
function walk(d, out) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else if (/^replay_battles.*\.json$/.test(e.name)) out.push(p) } }
const files = []; walk('tools/captures', files)
const byRid = {}
for (const f of files) for (const r of JSON.parse(fs.readFileSync(f, 'utf8'))) {
  const rid = String(r.reportId)
  const flow = r.attackFlow || (r.detail && r.detail.attackFlow); if (!flow) continue
  if (!byRid[rid]) byRid[rid] = { r, flow, dflow: r.defenseFlow || (r.detail && r.detail.defenseFlow) }
}
const FRONT = [1, 4, 7, 10, 13, 16], MID = [2, 5, 8, 11, 14, 17]
function calc(pp) {
  let sum = 0, w = 0
  for (let i = 0; i < (pp || []).length; i++) {
    const e = pp[i]; if (!e) continue
    const n = i + 1, F = e.force || 0, I = e.iQ || 0
    sum += F + I
    if (FRONT.indexOf(n) >= 0) w += F * 1.5
    else if (MID.indexOf(n) >= 0) w += F + I
    else w += I
  }
  return { sum: sum, w: w }
}
const rows = []
for (const rid in byRid) {
  const rec = byRid[rid]
  for (const side of ['A', 'D']) {
    const flow = side === 'A' ? rec.flow : rec.dflow
    if (!flow || !flow.power) continue
    const who = side === 'A' ? rec.r.attacker : rec.r.defender
    const c = calc(flow.preparePower)
    rows.push({ f: rec.r._frame, side: side, nick: (who && who.nickname) || '?', panel: (who && who.power) || 0,
      P: flow.power, w: c.w, sum: c.sum, fin: (flow.finalPower || [0, 0, 0]).reduce(function (a, b) { return a + b }, 0) })
  }
}
let eq = 0
rows.forEach(function (r) { if (r.panel && Math.abs(r.panel - r.fin) < 5) eq++ })
console.log('面板 power ≈ ΣfinalPower 的侧数: ' + eq + '/' + rows.length)
const byNick = {}
rows.forEach(function (r) { (byNick[r.nick] = byNick[r.nick] || []).push(r) })
console.log('\n出现≥2次的玩家：')
Object.keys(byNick).forEach(function (k) {
  const v = byNick[k]; if (v.length < 2) return
  console.log('\n' + k + '  侧数' + v.length)
  console.log('   P/三排加权: ' + v.map(function (r) { return (r.P / r.w).toFixed(2) }).join(' '))
  console.log('   P-三排加权: ' + v.map(function (r) { return Math.round(r.P - r.w) }).join(' '))
  console.log('   面板power : ' + v.map(function (r) { return Math.round(r.panel) }).join(' '))
  console.log('   Σfinal    : ' + v.map(function (r) { return Math.round(r.fin) }).join(' '))
})
