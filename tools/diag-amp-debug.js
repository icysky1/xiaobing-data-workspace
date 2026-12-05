// 调试：实战4 amp 报文与逐单位 buffAmp/增量明细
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

const sides = L.buildBattleSides(slotsOf(CODES.MPO), slotsOf(CODES.EOm), LV, LV, 0, 0)

// 检查 amp 报文是否构建成功
;['ours', 'enemy'].forEach((sd) => {
  console.log('---- ' + sd + ' skills 中 amp 报文 ----')
  ;(sides[sd].skills || []).forEach((sk) => {
    if (sk.kind === 'amp') console.log(JSON.stringify(sk))
  })
  const ampEffs = []
  ;(sides[sd].skills || []).forEach((sk) => {
    if ((sk.tag || '').indexOf('技能加成') >= 0 || (sk.tag || '').indexOf('技能负面') >= 0) ampEffs.push(sk)
  })
  console.log('含「技能加成」tag 的报文数: ' + ampEffs.length)
})
const pA = battle.prepare(sides.ours)
const pB = battle.prepare(sides.enemy)
const one = battle.runOnce(pA, pB, { debug: 1 })

// 找出 amp 报文的施放与命中（debug 载荷无事件流，改为直接检查单位系数）
console.log('---- 逐单位 buffAmp / addF / addI ----')
;['ours', 'enemy'].forEach((sd) => {
  console.log('---- ' + sd + ' ----')
  one.units[sd].forEach((u) => {
    console.log((u.name || u.slot) + ' buffAmp=' + (u.buffAmp === undefined ? '-' : u.buffAmp) +
      ' negAmp=' + (u.negAmp === undefined ? '-' : u.negAmp) +
      ' f0=' + u.f0 + ' addF=' + u.addF + ' addI=' + u.addI + ' df=' + u.df)
  })
})
console.log('debug keys:', Object.keys(one).join(','))
