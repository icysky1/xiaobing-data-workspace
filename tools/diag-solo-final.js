// 用回放真值逐层结算，判断单挑是否影响 finalPower[0]
const fs = require('fs')
const d = JSON.parse(fs.readFileSync(__dirname + '/captures/replay_battles_1210b.json', 'utf8'))
const FRONT = [1, 2, 3, 4, 5, 6]

function layers(flow) {
  const cur = {}
  for (let i = 0; i < 18; i++) cur[i + 1] = flow.preparePower[i] ? { f: flow.preparePower[i].force, i: flow.preparePower[i].iQ } : { f: 0, i: 0 }
  const apply = (sp) => {
    for (const rd of Object.keys(sp || {}).sort((a, b) => +a - +b)) {
      for (const ent of Object.values(sp[rd] || {})) {
        if (!ent || !ent.targetsNew) continue
        for (const bs of Object.values(ent.targetsNew)) {
          if (!bs) continue
          for (const [k, v] of Object.entries(bs)) {
            const n = +k
            if (n > 0 && v && typeof v === 'object') cur[n] = { f: v.force === undefined ? cur[n].f : v.force, i: v.iQ === undefined ? cur[n].i : v.iQ }
          }
        }
      }
    }
  }
  apply(flow.skillPower)
  const s1 = JSON.parse(JSON.stringify(cur)) // 号位技能后
  apply(flow.eraSkillPower)
  const s2 = JSON.parse(JSON.stringify(cur)) // 阵营技能后（军师技前）
  apply(flow.schemePower)
  const s3 = cur // 军师技后
  return { s1, s2, s3 }
}
const front = (s) => FRONT.reduce((a, n) => a + Math.round(1.5 * (s[n] ? s[n].f : 0)), 0)
const rows = []
for (const r of d) {
  if (!r.attackFlow || !r.attackFlow.finalPower) continue
  for (const [side, flow] of [['攻', r.attackFlow], ['守', r.defenseFlow]]) {
    if (!flow || !flow.finalPower) continue
    const L = layers(flow)
    const f2 = front(L.s2), f3 = front(L.s3), fp = Math.round(flow.finalPower[0])
    const hasSch = !!(flow.schemePower && Object.keys(flow.schemePower).length)
    rows.push({ f: r._frame, side, f2, f3, fp, hasSch, r2: fp / f2, r3: fp / f3 })
  }
}
const noSch = rows.filter(x => !x.hasSch)
const hist = (a) => { a.sort((x, y) => x - y); const q = p => a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(3); return 'n=' + a.length + ' min ' + q(0) + ' p10 ' + q(.1) + ' p50 ' + q(.5) + ' p90 ' + q(.9) + ' max ' + q(1) }
console.log('无军师技  final/军师前前排:', hist(noSch.map(x => x.r2)))
console.log('有军师技  final/军师后前排:', hist(rows.filter(x => x.hasSch).map(x => x.r3)))
console.log('无军师技但偏离>2% 的场次:')
noSch.filter(x => Math.abs(x.r2 - 1) > 0.02).forEach(x => console.log('  f' + String(x.f).padEnd(4) + x.side + ' 军师前' + x.f2 + ' final' + x.fp + ' 比' + x.r2.toFixed(3)))
