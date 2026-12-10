// 整理 2026-12-10 第二轮抓包（重抓）的称王战回放 → replay_truth_1210b.json
// 格式与 6 场基准（replay_truth.json）一致，独立文件不覆盖基准。
// 输入：replay_battles_1210b.json（parse_replay_ws.py 输出）
const fs = require('fs')
const path = require('path')
const CAP = path.join(__dirname, 'captures')
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles_1210b.json'), 'utf8'))

// 号位交错映射：前排 1/4/7/10/13/16，中排 2/5/8/11/14/17，后排 3/6/9/12/15/18
const ROWS = [
  { name: 'front', slots: [1, 4, 7, 10, 13, 16] },
  { name: 'mid', slots: [2, 5, 8, 11, 14, 17] },
  { name: 'back', slots: [3, 6, 9, 12, 15, 18] },
]

function sideOf(bvKey, flowKey, rec) {
  const lineup = rec[bvKey].lineup || {}
  const prep = rec[flowKey].preparePower || []
  const final = rec[flowKey].finalPower || []
  const bySlot = {}
  for (let i = 0; i < 18; i++) {
    bySlot[i + 1] = {
      heroId: lineup[i + 1] || null,
      force: prep[i] ? +prep[i].force.toFixed(2) : 0,
      iQ: prep[i] ? +prep[i].iQ.toFixed(2) : 0,
    }
  }
  const emptyMismatch = []
  for (let n = 1; n <= 18; n++) {
    if (!bySlot[n].heroId && (bySlot[n].force > 0.5 || bySlot[n].iQ > 0.5)) {
      emptyMismatch.push({ slot: n, force: bySlot[n].force, iQ: bySlot[n].iQ })
    }
  }
  const rows = ROWS.map(r => {
    let f = 0, q = 0, heros = 0
    r.slots.forEach(n => { f += bySlot[n].force; q += bySlot[n].iQ; if (bySlot[n].heroId) heros++ })
    return { name: r.name, slots: r.slots, force: +f.toFixed(1), iQ: +q.toFixed(1), fPlusI: +(f + q).toFixed(1), heros }
  })
  return {
    lineup,
    bySlot,
    prepareRows: rows,
    finalPower: final.map(x => +x.toFixed(1)),
    gatherPower: +(rec[flowKey].gatherPower || 0).toFixed(1),
    initialPower: rec[flowKey].power,
    emptySlotMismatch: emptyMismatch,
  }
}

const out = data.map(r => ({
  frame: r._frame,
  reportId: r.reportId,
  townId: r.townId,
  slotId: r.slotId,
  time: r._time,
  success: r.success,
  attack: sideOf('attacker', 'attackFlow', r),
  defense: sideOf('defender', 'defenseFlow', r),
}))

const outPath = path.join(CAP, 'replay_truth_1210b.json')
fs.writeFileSync(outPath, JSON.stringify(out, null, 2))
console.log('输出', outPath, '共', out.length, '场\n')
let okCnt = 0, mismatchCnt = 0
const heroes = new Set(), towns = new Set()
let attackWin = 0
for (const o of out) {
  const sa = o.attack.finalPower.reduce((a, b) => a + b, 0)
  const sd = o.defense.finalPower.reduce((a, b) => a + b, 0)
  const ok = (sa > sd) === o.success
  if (ok) okCnt++
  const mismatch = o.attack.emptySlotMismatch.length + o.defense.emptySlotMismatch.length
  mismatchCnt += mismatch
  if (o.success) attackWin++
  towns.add(o.townId)
  Object.values(o.attack.lineup).forEach(h => heroes.add(h))
  Object.values(o.defense.lineup).forEach(h => heroes.add(h))
  console.log(
    `frame${String(o.frame).padStart(3)} ${o.time.slice(11, 19)} ${o.reportId} ` +
    `三排攻${JSON.stringify(o.attack.finalPower)} 守${JSON.stringify(o.defense.finalPower)} ` +
    `差${(sa - sd).toFixed(1)} ${o.success ? '攻胜' : '攻负'} ${ok ? '✓' : '✗判定不符'} 空位异常${mismatch}`
  )
}
console.log(`\n=== 汇总 ===`)
console.log('场次:', out.length)
console.log('胜负判定正确:', okCnt, '/', out.length)
console.log('攻胜/攻负:', attackWin, '/', out.length - attackWin)
console.log('空位异常合计:', mismatchCnt)
console.log('城池数:', towns.size, ' 城池ID:', [...towns].join(','))
console.log('英雄种类:', heroes.size)
