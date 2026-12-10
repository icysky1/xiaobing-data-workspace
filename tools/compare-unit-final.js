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

// 计算真值每个号位的"最终值"：进场preparePower + 逐回合skillPower最后一次快照 + eraSkill快照
function truthFinalBySlot(flow){
  const cur={};for(let i=0;i<18;i++)cur[i+1]={force:flow.preparePower[i]?flow.preparePower[i].force:0,iQ:flow.preparePower[i]?flow.preparePower[i].iQ:0};
  const apply=(sp)=>{for(const rd of Object.keys(sp||{}).sort((a,b)=>+a-+b))for(const ent of sp[rd])for(const bySlot of Object.values(ent.targetsNew||{}))for(const [ns,val] of Object.entries(bySlot)){const n=+ns;if(cur[n])cur[n]={force:val.force||0,iQ:val.iQ||0}}};
  apply(flow.skillPower);apply(flow.eraSkillPower);
  return cur;
}
const r=byFrame[47];
const sides=L.buildBattleSides(slotsFromLineup(r.attacker.lineup),slotsFromLineup(r.defender.lineup),PET_LV,PET_LV,0,0);
const res=battle.runOnce(sides.ours,sides.enemy,{debug:1,solo:false,instant:false});
const tf=truthFinalBySlot(r.attackFlow);
console.log('号位 英雄        真值终值 F/I      模拟f0+add F/I   差F     差I');
const lineup=r.attacker.lineup;
for(let n=1;n<=18;n++){
  const hid=lineup[n];if(!hid)continue;
  const u=res.units.ours.find(x=>x.slot===n);
  const t=tf[n];
  if(!u){continue}
  const simF=u.f0+(u.addF||0),simI=u.i0+(u.addI||0);
  console.log(String(n).padStart(2)+'  '+String(u.name).padEnd(10)+
    ` ${t.force.toFixed(1)}/${t.iQ.toFixed(1)}`.padEnd(16)+
    ` ${simF}/${simI}`.padEnd(16)+
    ` ${(simF-t.force).toFixed(1)}`.padEnd(8)+` ${(simI-t.iQ).toFixed(1)}`);
}
// 三排汇总对比
let suf=[0,0,0],sif=[0,0,0],taf=[0,0,0];
for(let n=1;n<=18;n++){
  if(!lineup[n])continue;const u=res.units.ours.find(x=>x.slot===n);const t=tf[n];if(!u)continue;
  const row=u.row,ri=row==='front'?0:row==='mid'?1:2;
  const simF=u.f0+(u.addF||0),simI=u.i0+(u.addI||0);
  // 真值按号位属于哪排（用游戏号位映射）
  const trin=n%3===1?0:n%3===2?1:2;
  if(ri===0){suf[0]+=simF*1.5;sif[0]+=simF*1.5}else if(ri===1){suf[1]+=simF+simI;sif[1]+=simF+simI}else{suf[2]+=simI;sif[2]+=simI}
  if(trin===0)taf[0]+=t.force*1.5;else if(trin===1)taf[1]+=t.force+t.iQ;else taf[2]+=t.iQ;
}
console.log('\n三排汇总（模拟技能后 vs 真值技能后）:');
console.log('模拟: 前'+sif[0].toFixed(0)+' 中'+sif[1].toFixed(0)+' 后'+sif[2].toFixed(0));
console.log('真值: 前'+taf[0].toFixed(0)+' 中'+taf[1].toFixed(0)+' 后'+taf[2].toFixed(0));
console.log('真值finalPower:',JSON.stringify(r.attackFlow.finalPower));
