// 回放真值整理器：把 replay_battles.json 整理成模拟器校准可直接用的格式
// 输出 tools/captures/replay_truth.json
//
// ★ 已确认的结构认知（2026-12-07 对账）：
// 1. 号位排布是"交错"的，不是连续分段：
//      前排 = 号位 1,4,7,10,13,16
//      中排 = 号位 2,5,8,11,14,17
//      后排 = 号位 3,6,9,12,15,18
//    （用 12 组 preparePower vs finalPower 的"最大排"一致性验证：交错映射 12/12，连续映射 0/12）
// 2. lineup 的号位 n 对应 preparePower[n-1]（空号位 13 的 prepare=nil，已验证）
// 3. finalPower 是服务器算好下发的，客户端无公式；skillPower 的 {force,iQ} 是"快照"语义
//    （同一号位被多技能重复记录且单调递增），不能简单全累加
// 4. 校准不需要还原 finalPower 公式——直接拿每排 finalPower 当真值，对比模拟器输出即可
const fs = require('fs')
const path = require('path')
const CAP = path.join(__dirname, 'captures')
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles.json'), 'utf8'))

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
  // 校验：无英雄的号位，prepare 应≈0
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
  time: r._time,
  success: r.success,
  attack: sideOf('attacker', 'attackFlow', r),
  defense: sideOf('defender', 'defenseFlow', r),
}))

const outPath = path.join(CAP, 'replay_truth.json')
fs.writeFileSync(outPath, JSON.stringify(out, null, 2))

console.log('输出', outPath, '共', out.length, '场\n')
for (const o of out) {
  for (const k of ['attack', 'defense']) {
    const s = o[k]
    console.log(
      `frame${o.frame} ${k.padEnd(7)} 三排真值=${JSON.stringify(s.finalPower).padEnd(26)} ` +
      `prepare(f+i)=${JSON.stringify(s.prepareRows.map(r => r.fPlusI)).padEnd(24)} ` +
      `空号位异常=${s.emptySlotMismatch.length ? JSON.stringify(s.emptySlotMismatch) : '无'}`
    )
  }
}
