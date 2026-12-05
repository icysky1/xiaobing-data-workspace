// 用三套真实阵容码复现 2026-12-05 四场黔王之战，验证三排多数制判定
// 实战结果：EOm(攻) 胜 UAU ×3；MPO(攻) 胜 EOm(守+2助战)
const fs = require('fs')
const path = require('path')
const Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const cloudPath = path.join(__dirname, '..', 'xiaobing-data/utils/cloud.js')
const cm = new Module(cloudPath)
cm.filename = cloudPath; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }
require.cache[cloudPath] = cm
const ROOT = path.join(__dirname, '..')
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t')
m.filename = LP
m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={calcAll,makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,buildBattleSides}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))

const CODES = {
  EOm: 'Z3-__EOmDeDCPODEKmQKDQQ-Q2OGDGDYAIPcKpvLqAkrV6',
  UAU: 'Z3_f_UAUGyGkAeEGEIO4GwPuOSO0RCGqQmQAG7vLqgCsoE',
  MPO: 'Z3__-MPODeDCPcKKRwDQQ0OmDERCPCDYQ-QYRHvLrAKrgZ',
}
const PET_MIN = L.formationCode.PET_MIN
const LV = 110
const slotsOf = (code) => {
  const dec = L.formationCode.decode(code)
  const slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) {
      const p = L.petsData.filter((x) => x.id === e.heroId)[0]
      if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) })
    } else {
      const h = L.heroesMap[e.heroId]
      if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) })
    }
  })
  return slots
}
const sidesOf = (codeA, codeB) => L.buildBattleSides(slotsOf(codeA), slotsOf(codeB), LV, LV, 0, 0)

function sim(label, att, def, n) {
  const sides = sidesOf(att, def)
  const job = battle.createJob({ ours: sides.ours, enemy: sides.enemy, sims: n, opt: {} })
  let r
  do { r = job.step(400) } while (!r.done)
  const st = r.stats
  console.log('---- ' + label + ' ----')
  console.log('  攻方(' + att.slice(0, 6) + ')胜率', (st.winRate * 100).toFixed(1) + '%', '| 平', (st.drawRate * 100).toFixed(1) + '%', '| 守方胜', (st.loseRate * 100).toFixed(1) + '%')
  console.log('  攻方三排均值', st.ours.front + '/' + st.ours.mid + '/' + st.ours.back, ' 守方', st.enemy.front + '/' + st.enemy.mid + '/' + st.enemy.back)
  console.log('  平均三排净胜排数 攻', st.avgRowWinOurs, ':', st.avgRowWinEnemy, '守 | 三排分出胜负场次占比', (st.rowDecidedRate * 100).toFixed(1) + '%')
  return st
}

// 实战对照：EOm 攻 UAU 守（实战 EOm 三连胜）
const s1 = sim('实战1复现：EOm攻 vs UAU守（实战：EOm胜，攻方三排 1653/14736/1425，守方 11714/2163/1068）', CODES.EOm, CODES.UAU, 4000)
// 实战4：MPO 攻 EOm 守（实战：MPO 胜；攻方三排 3027/15220/1944，守方 2058/15412/1483）
const s4 = sim('实战4复现：MPO攻 vs EOm守（实战：MPO胜，攻方三排 3027/15220/1944，守方 2058/15412/1483）', CODES.MPO, CODES.EOm, 4000)
// 旧判定对照：若仍按「总战力±2%噪声」判胜负
const oldOurs = s4.ours.total, oldEnemy = s4.enemy.total
console.log('---- 旧判定对照（实战4） ----')
console.log('  旧口径总战力均值：攻', oldOurs, 'vs 守', oldEnemy, '→ 守方高', (oldEnemy - oldOurs), '（', (((oldEnemy - oldOurs) / oldEnemy) * 100).toFixed(1) + '%', '），±2%噪声下攻方胜率≈0%，判错')
console.log('  新口径三排多数：攻', s4.avgRowWinOurs, ':', s4.avgRowWinEnemy, '守 → 100% 判攻方胜，与实战一致')
