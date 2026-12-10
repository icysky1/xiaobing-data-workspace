const fs=require('fs'),path=require('path'),Module=require('module');
global.Page=()=>{};global.wx={setStorageSync(){},getStorageSync(){return ''}};global.getApp=()=>({globalData:{publicConfig:{}}});
const cp=path.join(__dirname,'..','xiaobing-data/utils/cloud.js');const cm=new Module(cp);cm.filename=cp;cm.loaded=true;cm.exports={cloud:{},publicConfig:{}};require.cache[cp]=cm;
const ROOT=path.join(__dirname,'..');const LP=path.join(ROOT,'xiaobing-data/pages/lineup/lineup.js');const m=new Module('t');m.filename=LP;m.paths=Module._nodeModulePaths(path.dirname(LP));
m._compile(fs.readFileSync(LP,'utf8')+'\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}',LP);
const L=m.exports;const battle=require(path.join(ROOT,'xiaobing-data/utils/battleSim.js'));
const PET_LV=110,CAP=path.join(__dirname,'captures');
const data=JSON.parse(fs.readFileSync(path.join(CAP,'replay_battles_1210b.json'),'utf8'));const byFrame={};data.forEach(r=>byFrame[r._frame]=r);
const noToIdx={};L.withSlotNo(L.makeSlots()).forEach(s=>noToIdx[s.no]=s.idx);
function slotsFromLineup(lineup){const slots=L.makeSlots();Object.keys(lineup).forEach(k=>{const n=+k,h=lineup[k];if(!h)return;const idx=noToIdx[n];if(idx===undefined)return;if(h>=L.formationCode.PET_MIN){const p=L.petsData.filter(x=>x.id===h)[0];if(p)slots[idx]={...slots[idx],unit:L.petCard(p)}}else{const hr=L.heroesMap[h];if(hr)slots[idx]={...slots[idx],unit:L.heroCard(hr)}}});return slots}
const r=byFrame[47];
const sides=L.buildBattleSides(slotsFromLineup(r.attacker.lineup),slotsFromLineup(r.defender.lineup),PET_LV,PET_LV,0,0);
const res=battle.runOnce(sides.ours,sides.enemy,{debug:1,solo:false,instant:false});
console.log('runOnce keys:',Object.keys(res));
console.log('units.ours len:',res.units&&res.units.ours&&res.units.ours.length);
console.log('units.ours[0]:',JSON.stringify(res.units&&res.units.ours&&res.units.ours[0]));
// 按号位对比 f0/i0 vs 真值preparePower
const lineup=r.attacker.lineup;
console.log('\n号位 英雄        真值F/I(47)     模拟f0/i0     差(F)   差(I)');
for(let n=1;n<=18;n++){
  const hid=lineup[n];if(!hid)continue;
  const u=res.units.ours.find(x=>x.slot===n);
  const p=r.attackFlow.preparePower[n-1];
  if(!u){console.log('号'+n+' 无debug单位');continue}
  console.log(String(n).padStart(2)+'  '+String(u.name).padEnd(10)+
    ` ${p.force.toFixed(1)}/${p.iQ.toFixed(1)}`.padEnd(16)+
    ` ${u.f0}/${u.i0}`.padEnd(14)+
    ` ${(u.f0-p.force).toFixed(1)}`.padEnd(8)+` ${(u.i0-p.iQ).toFixed(1)}`);
}
