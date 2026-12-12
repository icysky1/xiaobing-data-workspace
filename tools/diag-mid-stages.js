// 中排逐阶段诊断：对所有回放重建真值逐阶段三排，验证与模拟器的一致性
// 真值阶段: preparePower(进场/被动后) → skillPower累积 → eraSkillPower累积 → schemePower累积 → finalPower
// 号位映射: n%3==1 前排, n%3==2 中排, n%3==0 后排
// 三排战力: 前排=Σf*1.5, 中排=Σ(f+i), 后排=Σi
// 己方号位: attackFlow/defenseFlow 内 targetsNew 正号键=己方, 负号键=对方(忽略)
const fs = require('fs'), path = require('path'), Module = require('module')
global.Page = () => {}; global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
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
const noToIdx = {}; L.withSlotNo(L.makeSlots()).forEach(s => { noToIdx[s.no] = s.idx })

function slotsOf(lineup) {
  const ss = L.makeSlots()
  Object.keys(lineup).forEach(k => {
    const n = +k, h = lineup[k]; if (!h) return
    const idx = noToIdx[n]; if (idx === undefined) return
    if (h >= L.formationCode.PET_MIN) { const p = L.petsData.filter(x => x.id === h)[0]; if (p) ss[idx] = { ...ss[idx], unit: L.petCard(p) } }
    else { const hr = L.heroesMap[h]; if (hr) ss[idx] = { ...ss[idx], unit: L.heroCard(hr) } }
  })
  return ss
}

// 重置为进场态（preparePower），号位1..18
function initCur(flow) {
  const cur = {}
  for (let i = 0; i < 18; i++) {
    const p = flow.preparePower[i]
    cur[i + 1] = { f: p ? p.force : 0, i: p ? p.iQ : 0 }
  }
  return cur
}
// apply 某阶段的 targetsNew，只取己方(正号键)
function applyStage(cur, sp) {
  if (!sp) return
  for (const rd of Object.keys(sp).sort((a, b) => +a - +b)) {
    const ents = Array.isArray(sp[rd]) ? sp[rd] : [sp[rd]]
    for (const ent of ents) {
      const tn = ent.targetsNew || {}
      for (const caster of Object.keys(tn)) {
        for (const s of Object.keys(tn[caster])) {
          const n = +s
          if (n > 0 && cur[n]) {
            const v = tn[caster][s]
            cur[n] = { f: v.force || 0, i: v.iQ || 0 }
          }
        }
      }
    }
  }
}
function rows(cur) {
  let f = 0, mid = 0, b = 0
  for (let n = 1; n <= 18; n++) {
    const c = cur[n]; if (!c) continue
    if (n % 3 === 1) f += c.f * 1.5
    else if (n % 3 === 2) mid += c.f + c.i
    else b += c.i
  }
  return [Math.round(f), Math.round(mid), Math.round(b)]
}
function truthStages(flow) {
  const cur = initCur(flow)
  const s0 = rows(cur) // 进场
  applyStage(cur, flow.skillPower); const s1 = rows(cur) // 号位技后
  applyStage(cur, flow.eraSkillPower); const s2 = rows(cur) // 阵容技后
  applyStage(cur, flow.schemePower); const s3 = rows(cur) // 军师技后
  return { entry: s0, slot: s1, era: s2, scheme: s3, final: flow.finalPower }
}

const dataFiles = ['replay_battles_1210b.json']
const file = process.argv[2] || 'replay_battles_1210b.json'
const data = JSON.parse(fs.readFileSync(path.join(CAP, file), 'utf8'))
const N = +(process.env.N || 8)

console.log('文件', file, '场数', data.length)
console.log('='.repeat(110))
console.log('阶段缩写: E=进场 S=号位技后 R=阵容技后 C=军师技后 F=finalPower')
console.log('中排误差列: (模拟器值-真值)/真值')

// 逐场：先打印真值逐阶段中排，验证累积self-consistency
const summary = { entryErr: [], finalErr: [], midErrByStage: {} }
let idx = 0
for (const r of data) {
  if (!r.attackFlow || !r.attackFlow.finalPower || !r.attacker || !r.attacker.lineup) continue
  const tA = truthStages(r.attackFlow)
  // 自验证：scheme阶段累积值应≈finalPower（单挑可能让前排差一点）
  const selfChk = tA.scheme.map((x, i) => Math.abs(x - tA.final[i]))
  if (idx < 12) {
    console.log(`f${r._frame} 攻真值中排 E${tA.entry[1]} S${tA.slot[1]} R${tA.era[1]} C${tA.scheme[1]} F${tA.final[1]}  自验差(前/中/后)${selfChk.join('/')}`)
  }
  idx++
}
console.log('\n真值侧共', idx, '场')
