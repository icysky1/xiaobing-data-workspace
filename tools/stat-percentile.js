// 严格检验：每场真值在模拟器分布中的百分位。若系统性偏离50%，说明模拟器有系统偏差
const fs=require('fs'),path=require('path'),Module=require('module');
global.Page=()=>{};global.wx={setStorageSync(){},getStorageSync(){return ''}};global.getApp=()=>({globalData:{publicConfig:{}}});
const cp=path.join(__dirname,'..','xiaobing-data/utils/cloud.js');const cm=new Module(cp);cm.filename=cp;cm.loaded=true;cm.exports={cloud:{},publicConfig:{}};require.cache[cp]=cm;
const ROOT=path.join(__dirname,'..');const LP=path.join(ROOT,'xiaobing-data/pages/lineup/lineup.js');const m=new Module('t');m.filename=LP;m.paths=Module._nodeModulePaths(path.dirname(LP));
m._compile(fs.readFileSync(LP,'utf8')+'\nmodule.exports={makeSlots,heroCard,petCard,heroesMap,petsData,withSlotNo,buildBattleSides,formationCode}',LP);
const L=m.exports;const battle=require(path.join(ROOT,'xiaobing-data/utils/battleSim.js'));
const PET_LV=110,NSIM=Number(process.argv[2]||120),CAP=path.join(__dirname,'captures');
const data=JSON.parse(fs.readFileSync(path.join(CAP,'replay_battles_1210b.json'),'utf8'));
const noToIdx={};L.withSlotNo(L.makeSlots()).forEach(s=>noToIdx[s.no]=s.idx);
function slots(lineup){const ss=L.makeSlots();Object.keys(lineup).forEach(k=>{const n=+k,h=lineup[k];if(!h)return;const idx=noToIdx[n];if(idx===undefined)return;if(h>=L.formationCode.PET_MIN){const p=L.petsData.filter(x=>x.id===h)[0];if(p)ss[idx]={...ss[idx],unit:L.petCard(p)}}else{const hr=L.heroesMap[h];if(hr)ss[idx]={...ss[idx],unit:L.heroCard(hr)}}});return ss}
const DIM=['攻前','攻中','攻后','守前','守中','守后'];
const pcts={};DIM.forEach(d=>pcts[d]=[]);
const outside={};DIM.forEach(d=>outside[d]={low:0,high:0});
let n=0;
for(const r of data){
  if(!r.attackFlow.finalPower||!r.defenseFlow.finalPower)continue;
  const sides=L.buildBattleSides(slots(r.attacker.lineup),slots(r.defender.lineup),PET_LV,PET_LV,0,0);
  const dist=[[],[],[],[],[],[]];
  for(let i=0;i<NSIM;i++){const res=battle.runOnce(sides.ours,sides.enemy,{solo:true});
    dist[0].push(res.ours.front);dist[1].push(res.ours.mid);dist[2].push(res.ours.back);dist[3].push(res.enemy.front);dist[4].push(res.enemy.mid);dist[5].push(res.enemy.back)}
  const truth=[...r.attackFlow.finalPower,...r.defenseFlow.finalPower];
  for(let i=0;i<6;i++){
    dist[i].sort((a,b)=>a-b);
    const tv=truth[i];
    let below=0;for(const v of dist[i])if(v<tv)below++;
    const pct=below/dist[i].length*100;
    pcts[DIM[i]].push(pct);
    if(pct<2.5)outside[DIM[i]].low++;
    if(pct>97.5)outside[DIM[i]].high++;
  }
  n++;
}
console.log(`检验 ${n} 场，每场模拟${NSIM}次，真值在模拟分布中的百分位（50%=正中，<2.5%或>97.5%=落区间外）\n`);
for(const d of DIM){
  const arr=pcts[d];
  const avg=arr.reduce((a,b)=>a+b,0)/arr.length;
  const median=[...arr].sort((a,b)=>a-b)[Math.floor(arr.length/2)];
  console.log(`${d}: 平均百分位 ${avg.toFixed(1)}%  中位 ${median.toFixed(1)}%  落区间外: 低${outside[d].low} 高${outside[d].high}  (共${arr.length})`);
}
