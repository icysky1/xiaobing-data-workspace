// 验证：8场军师技中3场确凿削减(-15%=Lv6)，用不同后排智力口径算比值，看哪个落进正确档位
// triggerCodition(‰): Lv1(833,1000] Lv2(714,833] Lv3(526,714] Lv4(400,526] Lv5(333,400] Lv6(250,333] Lv7(200,250] Lv8(0,200]
const fs = require('fs'), path = require('path'), Module = require('module');
const CAP = path.join(__dirname, 'captures');
const data = JSON.parse(fs.readFileSync(path.join(CAP, 'replay_battles_1210b.json'), 'utf8'));
const byFrame = {}; data.forEach(r => byFrame[r._frame] = r);

global.Page = () => {}; global.wx = { setStorageSync() {}, getStorageSync() { return ''; } }; global.getApp = () => ({ globalData: { publicConfig: {} } });
const ROOT = path.join(__dirname, '..');
const cp = path.join(ROOT, 'xiaobing-data/utils/cloud.js'); const cm = new Module(cp); cm.filename = cp; cm.loaded = true; cm.exports = { cloud: {}, publicConfig: {} }; require.cache[cp] = cm;
const LP = path.join(ROOT, 'xiaobing-data/pages/lineup/lineup.js'); const m = new Module('t'); m.filename = LP; m.paths = Module._nodeModulePaths(path.dirname(LP));
m._compile(fs.readFileSync(LP, 'utf8') + '\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}', LP);
const L = m.exports;
const noToIdx = {}; L.withSlotNo(L.makeSlots()).forEach(s => noToIdx[s.no] = s.idx);
function slots(lineup) {
  const ss = L.makeSlots();
  Object.keys(lineup).forEach(k => { const n = +k, h = lineup[k]; if (!h) return; const idx = noToIdx[n]; if (idx === undefined) return;
    if (h >= L.formationCode.PET_MIN) { const p = L.petsData.filter(x => x.id === h)[0]; if (p) ss[idx] = { ...ss[idx], unit: L.petCard(p) }; }
    else { const hr = L.heroesMap[h]; if (hr) ss[idx] = { ...ss[idx], unit: L.heroCard(hr) }; } });
  return ss;
}
const BACKS = [3, 6, 9, 12, 15, 18];
// 三种口径算一方后排智力
function backI_Static(sides, ours) { const r = sides.res[ours ? 'ours' : 'enemy'].rows.back; return (r[0] + r[1]) / 2; }
function backI_Entry(flow) { let s = 0; for (const n of BACKS) { const p = flow.preparePower[n - 1]; if (p) s += p.iQ; } return s; }
function backI_Final(flow) {
  const cur = {}; for (let i = 0; i < 18; i++) cur[i + 1] = { f: flow.preparePower[i] ? flow.preparePower[i].force : 0, i: flow.preparePower[i] ? flow.preparePower[i].iQ : 0 };
  const ap = sp => { for (const rd of Object.keys(sp || {}).sort((a, b) => +a - +b)) for (const e of sp[rd]) for (const bs of Object.values(e.targetsNew || {})) for (const [ns, v] of Object.entries(bs)) { const n = +ns; if (cur[n]) cur[n] = { f: v.force || 0, i: v.iQ || 0 }; } };
  ap(flow.skillPower); ap(flow.eraSkillPower);
  let s = 0; for (const n of BACKS) s += cur[n].i; return s;
}
function tierOf(ratio) { // ratio = 弱/强, 0~1
  const p = ratio * 1000;
  if (p > 833) return 'Lv1'; if (p > 714) return 'Lv2'; if (p > 526) return 'Lv3'; if (p > 400) return 'Lv4';
  if (p > 333) return 'Lv5'; if (p > 250) return 'Lv6'; if (p > 200) return 'Lv7'; return 'Lv8';
}
function ratioStr(a, b) { const lo = Math.min(a, b), hi = Math.max(a, b); return hi > 0 ? (lo / hi) : 0; }

console.log('3场确凿削减样本(真值=Lv6长平深渊 -15%, 比值应落 250~333‰)\n');
for (const f of [121, 133, 144]) {
  const r = byFrame[f];
  const sides = L.buildBattleSides(slots(r.attacker.lineup), slots(r.defender.lineup), 110, 110, 0, 0);
  const statA = backI_Static(sides, true), statD = backI_Static(sides, false);
  const entA = backI_Entry(r.attackFlow), entD = backI_Entry(r.defenseFlow);
  const finA = backI_Final(r.attackFlow), finD = backI_Final(r.defenseFlow);
  console.log('frame' + f + ' 守方发动军师技削攻方, 真值档位=Lv6(-15%)');
  console.log('  静态区间中点: 攻' + statA.toFixed(0) + ' 守' + statD.toFixed(0) + ' 比值' + ratioStr(statA, statD).toFixed(3) + ' → ' + tierOf(ratioStr(statA, statD)) + ' (模拟现用)');
  console.log('  进场preparePower: 攻' + entA.toFixed(0) + ' 守' + entD.toFixed(0) + ' 比值' + ratioStr(entA, entD).toFixed(3) + ' → ' + tierOf(ratioStr(entA, entD)));
  console.log('  最终结算值: 攻' + finA.toFixed(0) + ' 守' + finD.toFixed(0) + ' 比值' + ratioStr(finA, finD).toFixed(3) + ' → ' + tierOf(ratioStr(finA, finD)));
}
