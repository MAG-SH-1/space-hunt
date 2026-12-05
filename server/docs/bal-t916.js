const C=require('/workspace/pwa-space-hunt/3d/cosmos.js');
const H=process.env.HR?null:null;
const sm=require('/workspace/pwa-space-hunt/3d/fixtures/starmap-funding.json');
const fresh=()=>C.buildWorld(JSON.parse(JSON.stringify(sm)));
const split=p=>{const j=Math.floor(p*0.2);return{small:p-j,jackpot:j}};
const sum=a=>a.reduce((x,y)=>x+y,0), med=a=>{a=[...a].sort((x,y)=>x-y);return a[Math.floor(a.length/2)]};
function stats(list,label){
  const ts=list.map(n=>n.treasure), g=ts.map(t=>t.guards), c=ts.map(t=>t.coins), hp=ts.map(t=>(t.guardHp||C.GUARD_HP)*t.guards);
  const nn=list.length>1?list.map(a=>Math.min(...list.filter(b=>b!==a).map(b=>C.dist(a,b)))):[0];
  const j=list.find(n=>n.treasure.jackpot), sm=list.filter(n=>!n.treasure.jackpot);
  const smHp=sum(sm.map(n=>(n.treasure.guardHp||C.GUARD_HP)*n.treasure.guards)), smC=sum(sm.map(n=>n.treasure.coins));
  console.log(`${label.padEnd(16)} клады ${String(list.length).padStart(2)} ◉${String(sum(c)).padStart(4)} стражей ${String(sum(g)).padStart(3)} (${(sum(g)/list.length).toFixed(2)}/клад) ◉/страж ${(sum(c)/sum(g)).toFixed(1).padStart(5)} | мелкие HP/◉ ${smC?(smHp/smC).toFixed(1):'-'} | джекпот ${j?`${j.treasure.coins}◉ ${j.treasure.guards}×${j.treasure.guardHp}HP =${j.treasure.guards*j.treasure.guardHp} (${(j.treasure.guards*j.treasure.guardHp/j.treasure.coins).toFixed(1)} HP/◉)`:'нет'} | NN min/med/max ${Math.round(Math.min(...nn))}/${Math.round(med(nn))}/${Math.round(Math.max(...nn))}`);
  console.log('   rows:', list.map((n,i)=>`${c[i]}◉/${g[i]}g${ts[i].jackpot?'J':''}`).join(' '));
}
let w=fresh(); stats(w.treasures,'offline 24');
const place=(pool,seed)=>{w=fresh(); w.treasures.forEach(n=>n.treasure=null); w.treasures=[]; const o=C.placeTicketPool(w,split(pool),seed,{guardHpX:10}); return [...o.small,...(o.jackpot?[o.jackpot]:[])];};
for (const h of [1,2,4,8,16]) stats(place(h*10,'s'+h),`tickets ${h}×10`);
for (const p of [100,200,500]) stats(place(p,'L'+p),`ledger ${p}`);
