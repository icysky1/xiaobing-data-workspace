// 验证：导入敌方阵容码后，敌方技能档位标签随敌方神兽更新（帝江→麒麟）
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

let passed = true
function ok(name, cond, extra) { console.log((cond ? '✅ ' : '❌ ') + name + (extra ? ' — ' + extra : '')); if (!cond) passed = false }

const CODE_DIJIANG = 'Z3f__CGyGkQcRiG6OUOSPuAUQAEIO0RCH4QmG3vLpArRmV' // 帝江
const CODE_QILIN = 'Z3_f_CGyH2O0OSH4QcNEGkOUMCGmEMG6AUAIGxvK3gPc_K'   // 麒麟

function makePage() {
  const page = Object.assign({}, CAPTURED)
  page.data = {
    codeText: '', petLvEnemy: 110, petLvOurs: 110, rankOurs: 0, rankEnemy: 0,
    side: 'enemy', codeTip: '', petPick: { lv: 110 },
  }
  page.model = { ours: { slots: L.makeSlots() }, enemy: { slots: L.makeSlots() } }
  page.setData = function (o) { Object.assign(this.data, o) }
  page.recalc = CAPTURED.recalc
  page.showDetail = () => {}
  page.refreshMyCode = () => {}
  page.enemyPetTierLabel = CAPTURED.enemyPetTierLabel
  return page
}

// 初始导入帝江 → 标签应含帝江
const page = makePage()
page.data.codeText = CODE_DIJIANG
page.importCode()
ok('导入帝江阵容 → 标签含帝江', (page.data.enemyPetTierLabel || '').indexOf('帝江') >= 0, page.data.enemyPetTierLabel)

// 换成麒麟阵容 → 标签必须同步变麒麟、不再出现帝江
page.data.codeText = CODE_QILIN
page.importCode()
const label = page.data.enemyPetTierLabel || ''
ok('换成麒麟阵容 → 标签含麒麟', label.indexOf('麒麟') >= 0, label)
ok('换成麒麟阵容 → 标签不再含帝江', label.indexOf('帝江') < 0)

// 敌方 slots 里的神兽确实是麒麟
const su = page.model.enemy.slots.filter((s) => s.unit && s.unit.kind === 'pet')[0]
ok('敌方 slots 神兽=麒麟', su && su.unit.name === '麒麟', su && su.unit.name)

// 等级变更仍正常刷新档位
page.commitPetLvEnemy(90)
ok('敌方等级改 90 → 标签仍为麒麟', (page.data.enemyPetTierLabel || '').indexOf('麒麟') >= 0 && page.data.petLvEnemy === 90)

console.log('\n' + (passed ? '✅ 全部通过' : '❌ 存在失败'))
process.exit(passed ? 0 : 1)
