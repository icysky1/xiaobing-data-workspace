// 验证 applyGenerated：胜率不足时不落盘阵容图谱、提示换神兽；胜利时正常落盘且无 ReferenceError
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
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={}', LP)

let passed = true
function ok(name, cond) { console.log((cond ? '✅ ' : '❌ ') + name); if (!cond) passed = false }

function makePage() {
  const origSlots = [{ unit: { name: '原有英雄' } }, null]
  const page = Object.assign({}, CAPTURED)
  page.data = {
    compare: { has: true, ours: { total: { min: 100, max: 200 } }, enemy: { total: { min: 300, max: 400 } } },
    genBanned: { open: false, names: [], chips: [{ name: '旧卡', banned: false }], enemySig: '' },
  }
  page.model = { ours: { slots: origSlots.slice() } }
  page._prevOurs = null
  page.setData = function (o) { Object.assign(this.data, o) }
  page.recalc = () => {}
  return { page, origSlots }
}
const job = { toSlots: () => [{ unit: { name: '生成英雄' } }], stats: { evals: 600, enemyRows: [] }, focusRow: 'mid' }
const r = { state: {}, pet: { name: '天狗' } }

// ---- 场景1：胜率不足（模拟 110 天狗打帝江偏科阵容，胜率 1%）----
{
  const { page, origSlots } = makePage()
  CAPTURED.applyGenerated.call(page, job, r, r.pet, 5000, 'Lv110', { winRate: 0.01, ours: 10000, enemy: 15000 })
  const tip = '❌ 未找到可战胜敌方阵容，请尝试更换神兽重新生成阵容。'
  ok('失败：genTip 为「换神兽」提示', page.data.genTip === tip)
  ok('失败：genFailed=true', page.data.genFailed === true)
  ok('失败：genRunning=false / genProgress 清空', page.data.genRunning === false && page.data.genProgress === '')
  ok('失败：未改动棋盘（model.ours.slots 保持原阵容）', page.model.ours.slots === origSlots || JSON.stringify(page.model.ours.slots) === JSON.stringify(origSlots))
  ok('失败：未把生成阵容写进 board', page.data.board === undefined)
  ok('失败：_prevOurs 未设置（无可撤销）', page._prevOurs === null)
  ok('失败：toast 文案一致', TOASTS[TOASTS.length - 1] === '未找到可战胜敌方阵容，请尝试更换神兽重新生成阵容。')
  ok('失败：chips 被清空', page.data.genBanned.chips.length === 0)
}

// ---- 场景2：胜率达标（雷兽 99.9%）----
{
  const { page, origSlots } = makePage()
  CAPTURED.applyGenerated.call(page, job, r, r.pet, 5000, 'Lv110', { winRate: 0.999, ours: 18000, enemy: 12000 })
  ok('成功：genTip 标注胜率与克制阵容', page.data.genTip.indexOf('已找到可战胜敌方的克制阵容') >= 0 && page.data.genTip.indexOf('100%') >= 0)
  ok('成功：genFailed=false', page.data.genFailed === false)
  ok('成功：生成阵容已落盘到棋盘', JSON.stringify(page.model.ours.slots) !== JSON.stringify(origSlots) && Array.isArray(page.data.board))
  ok('成功：_prevOurs 保存了原阵容（可撤销）', Array.isArray(page._prevOurs))
  ok('成功：toast 无 ReferenceError（正常出提示）', TOASTS[TOASTS.length - 1] === '已生成克制阵容')
}

// ---- 场景3：胜率恰好 50% 视为可胜 ----
{
  const { page } = makePage()
  CAPTURED.applyGenerated.call(page, job, r, r.pet, 5000, 'Lv110', { winRate: 0.5, ours: 13000, enemy: 12000 })
  ok('50%：判为可胜并落盘', page.data.genFailed === false && Array.isArray(page.data.board))
}

console.log('\n' + (passed ? '✅ 全部通过' : '❌ 存在失败'))
process.exit(passed ? 0 : 1)
