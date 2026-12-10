// 分析A：对战双方阵容完全相同的场次，统计三排最终战力真值的波动区间
// 分析B：同一攻击阵容对不同防守阵容，看攻方三排真值变化
const fs = require('fs')
const path = require('path')
const CAP = path.join(__dirname, 'captures')

// 加载多批次真值
function load(name) {
  const p = path.join(CAP, name)
  if (!fs.existsSync(p)) return []
  return JSON.parse(fs.readFileSync(p, 'utf8'))
}
const batches = [
  ['b6', load('replay_truth.json')],           // 6场基准
  ['b15', load('replay_truth_1210.json')],     // 第一轮15场
  ['b41', load('replay_truth_1210b.json')],    // 第二轮41场
]
let all = []
for (const [tag, arr] of batches) arr.forEach(t => all.push({ ...t, _tag: tag }))
console.log('加载场次:', batches.map(([t, a]) => `${t}:${a.length}`).join(' '), ' 合计', all.length)

// lineup 签名：号位->英雄 映射（排序后），把神兽号和英雄号都算进去
function sig(lineup) {
  return Object.keys(lineup).filter(k => lineup[k]).sort((a, b) => +a - +b)
    .map(k => `${k}:${lineup[k]}`).join('|')
}
function matchSig(t) { return sig(t.attack.lineup) + ' ## ' + sig(t.defense.lineup) }
function fpSum(a) { return a.reduce((x, y) => x + y, 0) }

// ===== 分析A：完全相同的对阵 =====
const groups = {}
for (const t of all) {
  const k = matchSig(t)
  ;(groups[k] = groups[k] || []).push(t)
}
const repeatGroups = Object.entries(groups).filter(([k, v]) => v.length >= 2)
console.log(`\n===== 分析A：相同对阵分组 =====`)
console.log('相同对阵（双方阵容完全一致）的组数:', repeatGroups.length)
for (const [k, v] of repeatGroups) {
  console.log(`\n--- 组（${v.length}场）: ${v.map(t => t._tag + '#' + t.frame).join(', ')} ---`)
  const [as, ds] = k.split(' ## ')
  console.log('  攻阵容:', as.slice(0, 100) + (as.length > 100 ? '...' : ''))
  console.log('  守阵容:', ds.slice(0, 100) + (ds.length > 100 ? '...' : ''))
  const dims = ['front', 'mid', 'back']
  const Z = { front: '前', mid: '中', back: '后' }
  for (let i = 0; i < 3; i++) {
    const aVals = v.map(t => t.attack.finalPower[i])
    const dVals = v.map(t => t.defense.finalPower[i])
    const rng = (arr) => `${Math.min(...arr).toFixed(0)}~${Math.max(...arr).toFixed(0)} (极差${(Math.max(...arr) - Math.min(...arr)).toFixed(0)})`
    console.log(`  ${Z[dims[i]]}排 攻 ${aVals.map(x=>x.toFixed(0)).join('/')} → ${rng(aVals)}  |  守 ${dVals.map(x=>x.toFixed(0)).join('/')} → ${rng(dVals)}`)
  }
}

// ===== 分析B：同一攻击阵容对不同对手 =====
const byAttack = {}
for (const t of all) {
  const k = sig(t.attack.lineup)
  ;(byAttack[k] = byAttack[k] || []).push(t)
}
const repeatAtk = Object.entries(byAttack).filter(([k, v]) => v.length >= 2)
console.log(`\n\n===== 分析B：同一攻击阵容对不同对手 =====`)
console.log('重复出现的攻击阵容组数:', repeatAtk.length)
for (const [k, v] of repeatAtk.slice(0, 12)) {
  const distinctDef = new Set(v.map(t => sig(t.defense.lineup))).size
  console.log(`\n--- 攻阵容出现${v.length}次，不同对手${distinctDef}个: ${v.map(t => t._tag+'#'+t.frame).join(', ')} ---`)
  console.log('  攻阵容:', k.slice(0, 100) + (k.length > 100 ? '...' : ''))
  for (const t of v) {
    console.log(`    ${t._tag}#${t.frame} 守签名前40=${sig(t.defense.lineup).slice(0,40)} 攻三排=${JSON.stringify(t.attack.finalPower)} 结果=${t.success?'攻胜':'攻负'}`)
  }
}
