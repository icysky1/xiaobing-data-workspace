// 验证 flow.power = 三排加权(进场) + 玩家固定加成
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
    rows.push({ f: rec.r._frame, rid: rid, side: side, nick: (who && who.nickname) || '?', P: flow.power, w: c.w, sum: c.sum })
  }
}
// 每玩家残差统计
const byNick = {}
rows.forEach(function (r) { (byNick[r.nick] = byNick[r.nick] || []).push(r) })
console.log('玩家              侧数  残差均值   残差区间        残差/三排加权')
Object.keys(byNick).forEach(function (k) {
  const v = byNick[k].filter(function (r) { return r.w > 500 })
  if (v.length < 2) return
  const d = v.map(function (r) { return r.P - r.w })
  const avg = d.reduce(function (a, b) { return a + b }, 0) / d.length
  const mn = Math.min.apply(null, d), mx = Math.max.apply(null, d)
  const rel = v.map(function (r) { return (r.P - r.w) / r.w })
  console.log(k.padEnd(16) + String(v.length).padStart(3) + '  ' + Math.round(avg).toString().padStart(7) + '  ' + (Math.round(mn) + ' ~ ' + Math.round(mx)).padEnd(14) + '  ' + (rel.reduce(function (a, b) { return a + b }, 0) / rel.length * 100).toFixed(0) + '%')
})
// 全样本：残差/三排加权 的分布
const rel = rows.filter(function (r) { return r.w > 500 }).map(function (r) { return (r.P - r.w) / r.w })
rel.sort(function (a, b) { return a - b })
function q(p) { return rel[Math.min(rel.length - 1, Math.floor(rel.length * p))] }
console.log('\n全样本 (P-w)/w : p10 ' + q(.1).toFixed(3) + ' p50 ' + q(.5).toFixed(3) + ' p90 ' + q(.9).toFixed(3))
// 关键场
console.log('\n关键场：')
rows.filter(function (r) { return ['305', '1061', '791', '908', '568'].indexOf(String(r.f)) >= 0 }).forEach(function (r) {
  console.log('  f' + String(r.f).padEnd(5) + r.side + ' ' + r.nick.padEnd(8) + ' power=' + Math.round(r.P) + ' 三排加权=' + Math.round(r.w) + ' 残差=' + Math.round(r.P - r.w) + ' 比=' + (r.P / r.w).toFixed(2))
})
