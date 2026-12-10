// 验证：军师技档位用「技能结算后的动态后排智力」（客户端 getBackBattleNum 口径）
// 做法：清空 schemes 跑 runOnce 到军师技前，取双方后排 i0+addI 之和比值定档
const fs=require('fs'),path=require('path'),Module=require('module');
global.Page=()=>{};global.wx={setStorageSync(){},getStorageSync(){return ''}};global.getApp=()=>({globalData:{publicConfig:{}}});
const ROOT=path.join(__dirname,'..');
const cp=path.join(ROOT,'xiaobing-data/utils/cloud.js');const cm=new Module(cp);cm.filename=cp;cm.loaded=true;cm.exports={cloud:{},publicConfig:{}};require.cache[cp]=cm;
const LP=path.join(ROOT,'xiaobing-data/pages/lineup/lineup.js');const m=new Module('t');m.filename=LP;m.paths=Module._nodeModulePaths(path.dirname(LP));
m._compile(fs.readFileSync(LP,'utf8')+'\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}',LP);
const L=m.exports;const battle=require(path.join(ROOT,'xiaobing-data/utils/battleSim.js'));
const data=JSON.parse(fs.readFileSync(path.join(__dirname,'captures/replay_battles_1210b.json'),'utf8'));
const LVMAP={190001:1,190002:2,190003:3,190004:4,190005:5,190006:6,190007:7,190008:8};
function tierOf(r){const p=r*1000;return p>=833?1:p>=714?2:p>=526?3:p>=400?4:p>=333?5:p>=250?6:p>=200?7:8;}
const ratio=(a,b)=>{const lo=Math.min(a,b),hi=Math.max(a,b);return hi>0?lo/hi:0;};
const noToIdx={};L.withSlotNo(L.makeSlots()).forEach(s=>noToIdx[s.no]=s.idx);
function slots(lineup){const ss=L.makeSlots();Object.keys(lineup).forEach(k=>{const n=+k,h=lineup[k];if(!h)return;const idx=noToIdx[n];if(idx===undefined)return;if(h>=L.formationCode.PET_MIN){const p=L.petsData.filter(x=>x.id===h)[0];if(p)ss[idx]={...ss[idx],unit:L.petCard(p)}}else{const hr=L.heroesMap[h];if(hr)ss[idx]={...ss[idx],unit:L.heroCard(hr)}}});return ss}
function backI(us){return us.filter(u=>u.row==='back').reduce((s,u)=>s+(u.i0||0)+(u.addI||0),0)}

let hit=0,total=0;const miss=[];const detail=[];
for(const r of data){
  if(!r.attackFlow||!r.attackFlow.finalPower||!r.attacker||!r.defender||!r.attacker.lineup||!r.defender.lineup)continue;
  let truthLv=0;const asp=r.attackFlow.schemePower,dsp=r.defenseFlow.schemePower;
  if(asp&&Object.keys(asp).length)truthLv=LVMAP[Object.values(asp)[0].skillId];
  else if(dsp&&Object.keys(dsp).length)truthLv=LVMAP[Object.values(dsp)[0].skillId];
  if(!truthLv)continue;
  total++;
  const sides=L.buildBattleSides(slots(r.attacker.lineup),slots(r.defender.lineup),110,110,0,0);
  // 多跑取中位（技能概率随机），先单跑1次看
  const reps=[];
  for(let k=0;k<9;k++){
    const pA=battle.prepare(sides.ours); pA.schemes=[];
    const pB=battle.prepare(sides.enemy); pB.schemes=[];
    const res=battle.runOnce(pA,pB,{debug:1,solo:false,instant:false});
    reps.push([backI(res.units.ours),backI(res.units.enemy)]);
  }
  // 取后排和的中位
  const aArr=reps.map(x=>x[0]).sort((a,b)=>a-b), dArr=reps.map(x=>x[1]).sort((a,b)=>a-b);
  const a=aArr[4], d=dArr[4];
  const rr=ratio(a,d), t=tierOf(rr);
  if(t===truthLv)hit++; else miss.push('f'+r._frame+' 真L'+truthLv+' 动态L'+t+'('+(rr*1000).toFixed(0)+'‰ '+a.toFixed(0)+'/'+d.toFixed(0)+')');
  detail.push({f:r._frame,truthLv,t,rr,a,d});
}
console.log('动态口径(技能结算后后排智力,中位)命中: '+hit+'/'+total);
console.log('未中:');miss.forEach(x=>console.log('  '+x));
