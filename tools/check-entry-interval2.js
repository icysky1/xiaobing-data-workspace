const fs=require('fs'),path=require('path'),Module=require('module');
global.Page=()=>{};global.wx={setStorageSync(){},getStorageSync(){return ''}};global.getApp=()=>({globalData:{publicConfig:{}}});
const cp=path.join(__dirname,'..','xiaobing-data/utils/cloud.js');const cm=new Module(cp);cm.filename=cp;cm.loaded=true;cm.exports={cloud:{},publicConfig:{}};require.cache[cp]=cm;
const ROOT=path.join(__dirname,'..');const LP=path.join(ROOT,'xiaobing-data/pages/lineup/lineup.js');const m=new Module('t');m.filename=LP;m.paths=Module._nodeModulePaths(path.dirname(LP));
m._compile(fs.readFileSync(LP,'utf8')+'\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}',LP);
const L=m.exports,PET_LV=110,CAP=path.join(__dirname,'captures');
const data=JSON.parse(fs.readFileSync(path.join(CAP,'replay_battles_1210b.json'),'utf8'));const byFrame={};data.forEach(r=>byFrame[r._frame]=r);
const noToIdx={};L.withSlotNo(L.makeSlots()).forEach(s=>noToIdx[s.no]=s.idx);
function slotsFromLineup(lineup){const slots=L.makeSlots();Object.keys(lineup).forEach(k=>{const n=+k,h=lineup[k];if(!h)return;const idx=noToIdx[n];if(idx===undefined)return;if(h>=L.formationCode.PET_MIN){const p=L.petsData.filter(x=>x.id===h)[0];if(p)slots[idx]={...slots[idx],unit:L.petCard(p)}}else{const hr=L.heroesMap[h];if(hr)slots[idx]={...slots[idx],unit:L.heroCard(hr)}}});return slots}

// frame47 攻方：静态区间 vs 3场真值进场
const r=byFrame[47];
const sides=L.buildBattleSides(slotsFromLineup(r.attacker.lineup),slotsFromLineup(r.defender.lineup),PET_LV,PET_LV,0,0);
const units=sides.res.ours.units;  // 注意这个数组顺序是 slotIdx 顺序，不是号位
// 建立 name->unit; 用 lineup 号位找英雄
console.log('frame47 攻方：真值进场值是否落入静态 effF/effI 区间\n');
console.log('号位 英雄        effF区间         真值F(47/55/65)        位置   effI区间         真值I(47/55/65)       位置');
const lineup=r.attacker.lineup;
for(let n=1;n<=18;n++){
  const hid=lineup[n];if(!hid)continue;
  const u=units.find(x=>x.id===hid);
  if(!u){console.log('号'+n+' hero#'+hid+' 未找到静态单位');continue}
  const fs=[47,55,65].map(f=>byFrame[f].attackFlow.preparePower[n-1]);
  const fvals=fs.map(p=>p?p.force:0), ivals=fs.map(p=>p?p.iQ:0);
  const posF=fvals.map(v=>u.effFmax>u.effFmin?((v-u.effFmin)/(u.effFmax-u.effFmin)*100).toFixed(0):'-');
  const posI=ivals.map(v=>u.effImax>u.effImin?((v-u.effImin)/(u.effImax-u.effImin)*100).toFixed(0):'-');
  console.log(String(n).padStart(2)+'  '+String(u.name).padEnd(8)+
    ` [${u.effFmin.toFixed(1)},${u.effFmax.toFixed(1)}]`.padEnd(18)+
    ' '+fvals.map(v=>v.toFixed(1)).join('/').padEnd(20)+' '+posF.join('/').padEnd(6)+
    ` [${u.effImin.toFixed(1)},${u.effImax.toFixed(1)}]`.padEnd(18)+
    ' '+ivals.map(v=>v.toFixed(1)).join('/').padEnd(20)+' '+posI.join('/'));
}
