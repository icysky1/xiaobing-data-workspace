// 第3步诊断：把模拟器 units 的底数换成真值 preparePower（补上成长层），复用技能选择器，
// 看神兽技能引擎在正确底数下能否复现真值 finalPower。分离「成长层缺失」vs「神兽引擎错误」。
const fs = require('fs')
const path = require('path')
const Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const cp = path.join(__dirname, '..', 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const ROOT = path.join(__dirname, '..')
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode,collectSide,computeSide,basePowerOf,rankPctOf}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))

const PET_MIN = L.formationCode.PET_MIN
const noToIdx = {}
L.withSlotNo(L.makeSlots()).forEach((s) => { noToIdx[s.no] = s.idx })
// 模拟器 idx → 排（col）
const idxToRow = {}
L.makeSlots().forEach((s) => { idxToRow[s.idx] = s.col })

function slotsFromLineup(lineup) {
  const slots = L.makeSlots()
  Object.keys(lineup).forEach((k) => {
    const n = Number(k), hid = lineup[k]
    if (!hid) return
    const idx = noToIdx[n]
    if (idx === undefined) return
    if (hid >= PET_MIN) {
      const p = L.petsData.filter((x) => x.id === hid)[0]
      if (p) slots[idx] = { ...slots[idx], unit: L.petCard(p) }
    } else {
      const h = L.heroesMap[hid]
      if (h) slots[idx] = { ...slots[idx], unit: L.heroCard(h) }
    }
  })
  return slots
}

// 用真值 bySlot 覆盖 units 底数
function applyTruthBase(side, truthBySlot) {
  side.units.forEach((u) => {
    const no = (u.slot % 6) * 3 + ({ front: 0, mid: 1, back: 2 }[u.row] || 0) + 1
    const b = truthBySlot[String(no)]
    if (b && b.force > 0) {
      u.baseFmin = b.force; u.baseFmax = b.force
      u.baseImin = b.iQ; u.baseImax = b.iQ
    }
  })
}

function runTruthBase(t) {
  const aSlots = slotsFromLineup(t.attack.lineup)
  const dSlots = slotsFromLineup(t.defense.lineup)
  const sides = L.buildBattleSides(aSlots, dSlots, 110, 110, 0, 0)
  // 神兽继承会覆盖 base 为「同排英雄×inherit」，但我们直接用真值 prepare（已含游戏里的继承结果），
  // 所以把神兽 unit 的 inherit 清零，避免二次继承
  ;[sides.ours, sides.enemy].forEach((s) => {
    s.units.forEach((u) => { if (u.kind === 'pet') { u.inheritF = 0; u.inheritI = 0 } })
  })
  applyTruthBase(sides.ours, t.attack.bySlot)
  applyTruthBase(sides.enemy, t.defense.bySlot)
  const pA = battle.prepare(sides.ours)
  const pB = battle.prepare(sides.enemy)
  const r = battle.runOnce(pA, pB, { finalMult: 1 })
  return { ro: r.ours, re: r.enemy, trace: r }
}

const truth = JSON.parse(fs.readFileSync(path.join(__dirname, 'captures/replay_truth.json'), 'utf8'))
const fmt = (o) => o.front + '/' + o.mid + '/' + o.back
console.log('=== 用真值 prepare 底数跑模拟器（复用技能选择器，神兽inherit清零）===\n')
let hit = 0
for (const t of truth) {
  const { ro, re } = runTruthBase(t)
  const fa = t.attack.finalPower.map(Math.round)
  const fd = t.defense.finalPower.map(Math.round)
  const simA = [ro.front, ro.mid, ro.back]
  const simD = [re.front, re.mid, re.back]
  const ok = simA.every((v, i) => Math.abs(v - fa[i]) < 50)
  if (ok) hit++
  console.log('frame' + t.frame + (ok ? ' ✓' : '  '))
  console.log('  攻 模拟 ' + fmt(ro) + '  真值 ' + fa.join('/') + '  差 ' + simA.map((v, i) => v - fa[i]).join('/'))
  console.log('  守 模拟 ' + fmt(re) + '  真值 ' + fd.join('/') + '  差 ' + simD.map((v, i) => v - fd[i]).join('/'))
}
console.log('\n三排全命中(±50)场次: ' + hit + '/' + truth.length)
