// 关单挑后重算百分位，验证前排偏差是否来自单挑腰斩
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
const DIM=['攻前','攻中','攻后','守前','守中','守后'];
const pcts={};DIM.forEach(d=>pcts[d]=[]);
for(const r of data){
  if(!r.attackFlow.finalPower)continue;
  const sides=L.buildBattleSides(slots(r.attacker.lineup),slots(r.defender.lineup),110,110,0,0);
  const dist=[[],[],[],[],[],[]];
  for(let i=0;i<100;i++){const res=battle.runOnce(sides.ours,sides.enemy,{solo:false,instant:false});
    dist[0].push(res.ours.front);dist[1].push(res.ours.mid);dist[2].push(res.ours.back);dist[3].push(res.enemy.front);dist[4].push(res.enemy.mid);dist[5].push(res.enemy.back)}
  const truth=[...r.attackFlow.finalPower,...r.defenseFlow.finalPower];
  for(let i=0;i<6;i++){dist[i].sort((a,b)=>a-b);const tv=truth[i];let below=0;for(const v of dist[i])if(v<tv)below++;pcts[DIM[i]].push(below/dist[i].length*100)}
}
console.log('关单挑+关秒杀后，真值在模拟分布的百分位（对比开单挑版本）:');
for(const d of DIM){const arr=pcts[d];const avg=arr.reduce((a,b)=>a+b,0)/arr.length;console.log(`${d}: 平均 ${avg.toFixed(1)}%  中位 ${[...arr].sort((a,b)=>a-b)[Math.floor(arr.length/2)].toFixed(1)}%`)}
