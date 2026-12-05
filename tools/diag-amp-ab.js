// 对照：amp 报文开/关 4000场均值，量化增幅机制对实战4三排的贡献
const fs = require('fs')
const path = require('path')
const Module = require('module')
global.Page = () => {}
global.wx = { setStorageSync() {}, getStorageSync() { return '' } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = path.join(__dirname, '..')
const cloudPath = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cloudPath)
cm.filename = cloudPath; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }
require.cache[cloudPath] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t')
m.filename = LP
m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,formationCode,buildBattleSides}', LP)
const L = m.exports
const battle = require(path.join(ROOT, 'xiaobing-data/utils/battleSim.js'))

const CODES = {
  EOm: 'Z3-__EOmDeDCPODEKmQKDQQ-Q2OGDGDYAIPcKpvLqAkrV6',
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

const REAL = { ours: [3027, 15220, 1944], enemy: [2058, 15412, 1483] }

function run(tag, dropAmp) {
  const s = L.buildBattleSides(slotsOf(CODES.MPO), slotsOf(CODES.EOm), LV, LV, 0, 0)
  if (dropAmp) {
    s.ours.skills = s.ours.skills.filter((sk) => sk.kind !== 'amp')
    s.enemy.skills = s.enemy.skills.filter((sk) => sk.kind !== 'amp')
  }
  const job = battle.createJob({ ours: s.ours, enemy: s.enemy, sims: 4000, opt: {} })
  let r
  do { r = job.step(400) } while (!r.done)
  const st = r.stats
  console.log('[' + tag + '] 攻方胜率 ' + (st.winRate * 100).toFixed(1) + '%  三排均值 攻 ' +
    st.ours.front + '/' + st.ours.mid + '/' + st.ours.back + '  守 ' +
    st.enemy.front + '/' + st.enemy.mid + '/' + st.enemy.back)
  console.log('  残差(模拟-实战) 攻 ' + (st.ours.front - REAL.ours[0]) + '/' + (st.ours.mid - REAL.ours[1]) + '/' + (st.ours.back - REAL.ours[2]) +
    '  守 ' + (st.enemy.front - REAL.enemy[0]) + '/' + (st.enemy.mid - REAL.enemy[1]) + '/' + (st.enemy.back - REAL.enemy[2]))
}

run('amp开启', false)
run('amp关闭', true)
