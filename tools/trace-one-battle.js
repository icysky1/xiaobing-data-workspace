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
const frame=+(process.argv[2]||47);
const r=byFrame[frame];
const sides=L.buildBattleSides(slotsFromLineup(r.attacker.lineup),slotsFromLineup(r.defender.lineup),PET_LV,PET_LV,0,0);
console.log('frame'+frame+' 真值 finalPower 攻'+JSON.stringify(r.attackFlow.finalPower)+' 守'+JSON.stringify(r.defenseFlow.finalPower));
// 真值进场三排（preparePower汇总）
function entryRows(flow){const s={front:0,mid:0,back:0};for(let i=0;i<18;i++){const n=i+1,p=flow.preparePower[i]||{force:0,iQ:0};if(n%3===1)s.front+=p.force*1.5;else if(n%3===2)s.mid+=p.force+p.iQ;else s.back+=p.iQ;}return s;}
const ea=entryRows(r.attackFlow),ed=entryRows(r.defenseFlow);
console.log('真值进场三排 攻 前'+ea.front.toFixed(0)+'/中'+ea.mid.toFixed(0)+'/后'+ea.back.toFixed(0)+' 守 前'+ed.front.toFixed(0)+'/中'+ed.mid.toFixed(0)+'/后'+ed.back.toFixed(0));
console.log('\n--- 模拟器 trace（单场，关单挑）---');
battle.runOnce(sides.ours,sides.enemy,{trace:1,solo:false,instant:false});
