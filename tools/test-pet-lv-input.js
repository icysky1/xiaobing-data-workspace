// 验证：神兽等级输入框逐字回写（预览面板受控 value 必须 setData 才能输入）
// 真机不 setData 也能输入；预览 H5 模拟里 value 严格受控，必须回写
const fs = require('fs')
const path = require('path')
const Module = require('module')
let PAGE_CFG = null
global.Page = (cfg) => { PAGE_CFG = cfg }
global.wx = { setStorageSync() {}, getStorageSync() { return '' }, showToast() {} }
global.getApp = () => ({ globalData: { publicConfig: {} } })
const ROOT = path.join(__dirname, '..')
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js')
const cm = new Module(cp); cm.filename = cp; cm.loaded = true
cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js')
const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP))
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={}', LP)

// 构造最小 page 实例：data + setData + buildPetPickState
const page = Object.assign({}, PAGE_CFG)
page.data = {
  petPick: { id: 0, open: true, lv: 110, tierLabel: '', tiers: [] },
  petLvOurs: 110,
  petLvEnemy: 110,
  enemyPetTierLabel: '',
}
page.model = { enemy: { slots: [{ unit: { kind: 'pet', id: 0, name: '测试兽' } }] } }
page.setData = function (patch) {
  Object.keys(patch).forEach((k) => {
    const parts = k.split('.')
    if (parts.length === 1) this.data[k] = patch[k]
    else { this.data[parts[0]] = this.data[parts[0]] || {}; this.data[parts[0]][parts[1]] = patch[k] }
  })
}
page.recalc = function () {}

let pass = 0, fail = 0
const ok = (name, cond, got) => {
  if (cond) { pass++; console.log('  ✓', name) }
  else { fail++; console.log('  ✗', name, '→ got', JSON.stringify(got)) }
}

console.log('---- 我方神兽等级逐字输入 ----')
page.buildPetPickState = function (id, open, lv) {
  // 真实逻辑在原型里，这里用捕获配置的原方法
  return PAGE_CFG.buildPetPickState.call(this, id, open, lv)
}
page.onPetLvTyping({ detail: { value: '4' } })
ok('输入 "4" → petPick.lv 回写为字符串 "4"（预览可逐字显示）', page.data.petPick.lv === '4', page.data.petPick.lv)
ok('档位随输入实时更新（tierLabel 非空）', !!page.data.petPick.tierLabel, page.data.petPick.tierLabel)
page.onPetLvTyping({ detail: { value: '45' } })
ok('继续输入 "45" → lv="45"', page.data.petPick.lv === '45', page.data.petPick.lv)
page.onPetLvTyping({ detail: { value: '105' } })
ok('输入 "105" → lv="105"', page.data.petPick.lv === '105', page.data.petPick.lv)
const tier105 = page.data.petPick.tierLabel
page.onPetLvTyping({ detail: { value: '110' } })
ok('输入 "110" → lv="110"', page.data.petPick.lv === '110', page.data.petPick.lv)
ok('105 与 110 档位标签随等级变化', tier105 !== page.data.petPick.tierLabel, { tier105, tier110: page.data.petPick.tierLabel })

console.log('---- 我方提交（blur）----')
page.savePetPick = function (id, lv) { this.data.petPick.lv = lv; this.data.petLvOurs = lv }
ok('提交 "45" → 规范化数值 45', page.commitPetLv('45') === 45 && page.data.petLvOurs === 45, page.data.petLvOurs)
ok('越界 "999" → 夹到 110', page.commitPetLv('999') === 110, page.data.petLvOurs)
ok('清空 → 恢复已提交值 110', page.commitPetLv('') === 110 && page.data.petPick.lv === 110, page.data.petPick.lv)

console.log('---- 敌方神兽等级逐字输入 ----')
page.onPetLvEnemyTyping({ detail: { value: '3' } })
ok('输入 "3" → petLvEnemy 回写 "3"', page.data.petLvEnemy === '3', page.data.petLvEnemy)
ok('敌方档位标签随输入实时更新', !!page.data.enemyPetTierLabel, page.data.enemyPetTierLabel)
page.onPetLvEnemyTyping({ detail: { value: '35' } })
ok('输入 "35" → petLvEnemy 回写 "35"', page.data.petLvEnemy === '35', page.data.petLvEnemy)
ok('提交 "35" → 规范化数值 35', page.commitPetLvEnemy('35') === 35 && page.data.petLvEnemy === 35, page.data.petLvEnemy)
ok('清空 → 恢复已提交值 35', page.commitPetLvEnemy('') === 35 && page.data.petLvEnemy === 35, page.data.petLvEnemy)
ok('敌方无兽时档位标签给出提示', page.enemyPetTierLabel(50).indexOf('未上阵') >= 0 || page.enemyPetTierLabel(50).indexOf('档位') >= 0, page.enemyPetTierLabel(50))

console.log('\n通过 ' + pass + ' / 失败 ' + fail)
process.exit(fail ? 1 : 0)
