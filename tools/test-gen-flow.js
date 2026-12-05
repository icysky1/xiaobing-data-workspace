// 真实执行 generateCounter 全流程（含 setTimeout 分片、verifyTick、applyGenerated），
// 捕获运行时错误（如 dynEval 作用域 ReferenceError）——纯源码断言无法发现这类 bug
const fs = require('fs'), path = require('path'), Module = require('module')
let CAPTURED = null
global.Page = (cfg) => { CAPTURED = cfg }
global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = process.cwd()
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,formationCode}', LP)
const L = m.exports

const CODE = 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmG3vLpArRmV', PET_MIN = L.formationCode.PET_MIN
function slotsOf(code) {
  const dec = L.formationCode.decode(code), slots = L.makeSlots()
  L.formationCode.withRowCol(dec.heroes).forEach((e) => {
    const idx = e.row === 'back' ? e.col : e.row === 'mid' ? 6 + e.col : 12 + e.col
    if (e.heroId >= PET_MIN) { const p = L.petsData.filter((x) => x.id === e.heroId)[0]; if (p) slots[idx] = Object.assign({}, slots[idx], { unit: L.petCard(p) }) }
    else { const h = L.heroesMap[e.heroId]; if (h) slots[idx] = Object.assign({}, slots[idx], { unit: L.heroCard(h) }) }
  })
  return slots
}
const pet = L.petsData.filter((p) => p.name === '雷兽')[0]

const page = Object.assign({}, CAPTURED)
page.data = {
  genRunning: false, genBanned: { open: false, names: [], chips: [], enemySig: '' },
  petLvOurs: 110, petLvEnemy: 110, rankOurs: 0, rankEnemy: 0,
  petPick: { id: pet.id }, compare: null, side: 'ours', poolList: [], picking: null,
}
page.model = { ours: { slots: slotsOf(CODE).map(() => null) }, enemy: { slots: slotsOf(CODE) } }
const timeline = []
const t0 = Date.now()
page.setData = function (o) {
  if (o.genProgress !== undefined) timeline.push(o.genProgress)
  if (o.genTip && o.genTip.indexOf('生成失败') >= 0) timeline.push('ERROR:' + o.genTip)
  Object.assign(this.data, o)
}
page.enemySignature = () => 'sig'
page.recalc = () => {}
page.refreshMyCode = () => {}
page.showDetail = () => {}
page.savePetPick = () => {}
page.pickedPets = CAPTURED.pickedPets

let resolveDone, rejectDone
const donePromise = new Promise((res, rej) => { resolveDone = res; rejectDone = rej })
page.applyGenerated = function (job, r, p, cost, scope, verdict) { resolveDone({ verdict, evals: job.stats.evals }) }

// 捕获任何未处理异常（ReferenceError 等）
process.on('uncaughtException', (e) => rejectDone(e))

let passed = true
function ok(name, cond) { console.log((cond ? '✅ ' : '❌ ') + name); if (!cond) passed = false }

page.generateCounter()
const timer = setTimeout(() => rejectDone(new Error('超时15s未完成')), 15000)

donePromise.then(({ verdict, evals }) => {
  clearTimeout(timer)
  ok('generateCounter 正常走到 applyGenerated（无运行时错误）', true)
  ok('产出 verdict 胜率', verdict && verdict.winRate >= 0 && verdict.winRate <= 1)
  ok('未出现生成失败提示', !timeline.some((x) => x.indexOf('ERROR:') >= 0))
  ok('评估数合理(<700)', evals < 700)
  const total = ((Date.now() - t0) / 1000).toFixed(1)
  ok('总耗时 < 8s（实测 ' + total + 's）', (Date.now() - t0) < 8000)
  console.log('   进度更新次数:', timeline.length, '| 最终胜率', verdict ? (verdict.winRate * 100).toFixed(1) + '%' : 'null')
  process.exit(passed ? 0 : 1)
}).catch((e) => {
  clearTimeout(timer)
  console.log('❌ generateCounter 抛运行时错误:', e.message)
  console.log('   最后进度:', timeline[timeline.length - 1])
  process.exit(1)
})
