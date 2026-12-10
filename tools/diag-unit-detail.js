const fs=require('fs'),path=require('path'),Module=require('module');
global.Page=()=>{};global.wx={setStorageSync(){},getStorageSync(){return ''}};global.getApp=()=>({globalData:{publicConfig:{}}});
const cp=path.join(__dirname,'..','xiaobing-data/utils/cloud.js');const cm=new Module(cp);cm.filename=cp;cm.loaded=true;cm.exports={cloud:{},publicConfig:{}};require.cache[cp]=cm;
const ROOT=path.join(__dirname,'..');const LP=path.join(ROOT,'xiaobing-data/pages/lineup/lineup.js');const m=new Module('t');m.filename=LP;m.paths=Module._nodeModulePaths(path.dirname(LP));
m._compile(fs.readFileSync(LP,'utf8')+'\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode,collectSide,computeSide}',LP);
const L=m.exports,PET_LV=110,CAP=path.join(__dirname,'captures');
const data=JSON.parse(fs.readFileSync(path.join(CAP,'replay_battles_1210b.json'),'utf8'));const byFrame={};data.forEach(r=>byFrame[r._frame]=r);
const noToIdx={};L.withSlotNo(L.makeSlots()).forEach(s=>noToIdx[s.no]=s.idx);
function slotsFromLineup(lineup){const slots=L.makeSlots();Object.keys(lineup).forEach(k=>{const n=+k,h=lineup[k];if(!h)return;const idx=noToIdx[n];if(idx===undefined)return;if(h>=L.formationCode.PET_MIN){const p=L.petsData.filter(x=>x.id===h)[0];if(p)slots[idx]={...slots[idx],unit:L.petCard(p)}}else{const hr=L.heroesMap[h];if(hr)slots[idx]={...slots[idx],unit:L.heroCard(hr)}}});return slots}
const r=byFrame[47];
const sides=L.buildBattleSides(slotsFromLineup(r.attacker.lineup),slotsFromLineup(r.defender.lineup),PET_LV,PET_LV,0,0);
for(const id of [800487,800467,800494,800099]){
  const u=sides.res.ours.units.find(x=>x.id===id);
  console.log('\n=== '+id+' '+(u?u.name:'?')+' ===');
  if(u)console.log(JSON.stringify(u,null,1));
}
