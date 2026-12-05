// 回归：敌方 Z37 + 我方帝江，生成应能找到可胜阵容并落盘（曾因一刀切排除敌方英雄找不到）
const fs = require('fs'), path = require('path'), Module = require('module')
let CAPTURED = null
global.Page = (cfg) => { CAPTURED = cfg }
const TOASTS = []
global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast(o) { TOASTS.push(o.title) } }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = process.cwd()
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,formationCode}', LP)
const L = m.exports

const CODE_Z37 = 'Z37__COSGkOUNEEIQcGmPuO0O4GyAUGwPqAIQBvLqgNTX4'
const PET_MIN = L.formationCode.PET_MIN
function slotsOf(code) {
  const dec = L.formationCode.decode(code), slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) { const p = L.petsData.filter((x) => x.id === e.heroId)[0]; if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) }) }
    else { const h = L.heroesMap[e.heroId]; if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) }) }
  })
  return slots
}
const dijiang = L.petsData.filter((p) => p.name === '帝江')[0]
const page = Object.assign({}, CAPTURED)
page.data = {
  genRunning: false, genBanned: { open: false, names: [], chips: [], enemySig: '' },
  petLvOurs: 110, petLvEnemy: 110, rankOurs: 0, rankEnemy: 0,
  petPick: { id: dijiang.id, lv: 110 },
  compare: { has: true, ours: { total: { min: 100, max: 200 } }, enemy: { total: { min: 200, max: 300 } } },
  side: 'ours', poolList: [], picking: null, genFailed: false,
}
const origOurs = L.makeSlots()
page.model = { ours: { slots: origOurs.slice() }, enemy: { slots: slotsOf(CODE_Z37) } }
page.setData = function (o) { Object.assign(this.data, o) }
page.enemySignature = () => 'sig-z37'
page.recalc = () => {}
page.refreshMyCode = () => {}
page.showDetail = () => {}
page.savePetPick = () => {}
page.pickedPets = CAPTURED.pickedPets

let passed = true
function ok(name, cond, extra) { console.log((cond ? '✅ ' : '❌ ') + name + (extra ? ' — ' + extra : '')); if (!cond) passed = false }

const t0 = Date.now()
page.generateCounter()
const poll = setInterval(() => {
  // genTip 落定且 genRunning=false 表示流程结束
  if (page.data.genRunning === true || (page.data.genTip === '' && Date.now() - t0 < 500)) return
  if (!page.data.genTip && Date.now() - t0 < 14000) return
  clearInterval(poll)
  ok('生成未提示「未找到可战胜阵容」', (page.data.genTip || '').indexOf('未找到') < 0, page.data.genTip)
  ok('genFailed=false（判为可胜）', page.data.genFailed === false)
  ok('阵容已落盘（board 存在）', Array.isArray(page.data.board))
  ok('提示标注胜率', (page.data.genTip || '').indexOf('已找到') >= 0 && (page.data.genTip || '').indexOf('胜率') >= 0)
  ok('toast=已生成克制阵容', TOASTS[TOASTS.length - 1] === '已生成克制阵容', TOASTS[TOASTS.length - 1])
  console.log('   耗时 ' + ((Date.now() - t0) / 1000).toFixed(1) + 's | genTip: ' + (page.data.genTip || '').slice(0, 100))
  console.log('\n' + (passed ? '✅ 全部通过' : '❌ 存在失败'))
  process.exit(passed ? 0 : 1)
}, 50)
setTimeout(() => { clearInterval(poll); console.log('❌ 超时，genTip=', page.data.genTip); process.exit(1) }, 15000)
