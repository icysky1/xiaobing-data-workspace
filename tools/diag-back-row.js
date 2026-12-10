// 定位后排系统性高估：对比后排号位的模拟器 i0/addI vs 真值进场i/最终i
const fs=require('fs'),path=require('path'),Module=require('module');
global.Page=()=>{};global.wx={setStorageSync(){},getStorageSync(){return ''}};global.getApp=()=>({globalData:{publicConfig:{}}});
const cp=path.join(__dirname,'..','xiaobing-data/utils/cloud.js');const cm=new Module(cp);cm.filename=cp;cm.loaded=true;cm.exports={cloud:{},publicConfig:{}};require.cache[cp]=cm;
const ROOT=path.join(__dirname,'..');const LP=path.join(ROOT,'xiaobing-data/pages/lineup/lineup.js');const m=new Module('t');m.filename=LP;m.paths=Module._nodeModulePaths(path.dirname(LP));
m._compile(fs.readFileSync(LP,'utf8')+'\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}',LP);
const L=m.exports;const battle=require(path.join(ROOT,'xiaobing-data/utils/battleSim.js'));
const CAP=path.join(__dirname,'captures');
const data=JSON.parse(fs.readFileSync(path.join(CAP,'replay_battles_1210b.json'),'utf8'));
const noToIdx={};L.withSlotNo(L.makeSlots()).forEach(s=>noToIdx[s.no]=s.idx);
function slots(lineup){const ss=L.makeSlots();Object.keys(lineup).forEach(k=>{const n=+k,h=lineup[k];if(!h)return;const idx=noToIdx[n];if(idx===undefined)return;if(h>=L.formationCode.PET_MIN){const p=L.petsData.filter(x=>x.id===h)[0];if(p)ss[idx]={...ss[idx],unit:L.petCard(p)}}else{const hr=L.heroesMap[h];if(hr)ss[idx]={...ss[idx],unit:L.heroCard(hr)}}});return ss}
// 真值最终i（取每号位最后一次快照）
function truthFinalI(flow){const cur={};for(let i=0;i<18;i++)cur[i+1]={f:flow.preparePower[i]?flow.preparePower[i].force:0,i:flow.preparePower[i]?flow.preparePower[i].iQ:0};const ap=sp=>{for(const rd of Object.keys(sp||{}).sort((a,b)=>+a-+b))for(const e of sp[rd])for(const bs of Object.values(e.targetsNew||{}))for(const[ns,v]of Object.entries(bs)){const n=+ns;if(cur[n])cur[n]={f:v.force||0,i:v.iQ||0}}};ap(flow.skillPower);ap(flow.eraSkillPower);return cur}
const backs=[3,6,9,12,15,18];
let agg={simEntry:0,truthEntry:0,simFinal:0,truthFinal:0,count:0};
for(const r of data.slice(0,10)){
  if(!r.attackFlow.finalPower)continue;
  const sides=L.buildBattleSides(slots(r.attacker.lineup),slots(r.defender.lineup),110,110,0,0);
  const res=battle.runOnce(sides.ours,sides.enemy,{debug:1,solo:false,instant:false});
  const tf=truthFinalI(r.attackFlow);
  for(const n of backs){
    const u=res.units.ours.find(x=>x.slot===n);if(!u)continue;
    const p=r.attackFlow.preparePower[n-1]||{iQ:0};
    agg.simEntry+=u.i0;agg.truthEntry+=p.iQ;
    agg.simFinal+=u.i0+(u.addI||0);agg.truthFinal+=tf[n].i;agg.count++;
  }
}
console.log('后排号位累计（10场×6号位×攻方，取单场模拟）:');
console.log('进场智力: 模拟',agg.simEntry.toFixed(0),' 真值',agg.truthEntry.toFixed(0),' 差',(agg.simEntry-agg.truthEntry).toFixed(0));
console.log('最终智力: 模拟',agg.simFinal.toFixed(0),' 真值',agg.truthFinal.toFixed(0),' 差',(agg.simFinal-agg.truthFinal).toFixed(0),' 样本',agg.count);
