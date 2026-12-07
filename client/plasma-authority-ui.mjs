// Pure bounded presentation/reconciliation. Never computes damage, kills, cargo or rewards.
export function createVolleyPlan(){let next=0,invalidThrough=0,counts=new Map();return {
 merge(p,reset=false){if(!p||!Number.isSafeInteger(p.start)||!Array.isArray(p.counts))return;if(reset){next=p.start;counts.clear();}else next=Math.max(next,p.start);for(let i=0;i<Math.min(64,p.counts.length);i++)if(p.start+i>=next&&[1,2,3].includes(p.counts[i]))counts.set(p.start+i,p.counts[i]);for(const i of counts.keys())if(i<next||i>=next+64)counts.delete(i);},
 append(p){if(p&&Number.isSafeInteger(p.index)&&p.index>=next&&p.index<next+64&&[1,2,3].includes(p.count))counts.set(p.index,p.count);},
 peek(){const count=counts.get(next);return count?{index:next,count}:null;},
 consume(){const count=counts.get(next);if(!count)return null;const index=next++;counts.delete(index);return {index,count};},recover(p,requestSeq,lastSentSeq){if(!Number.isSafeInteger(requestSeq)||requestSeq<=invalidThrough)return false;invalidThrough=Math.max(requestSeq,lastSentSeq);this.merge(p,true);return true;},get next(){return next;},clear(){counts.clear();next=0;invalidThrough=0;}
};}
// t2721u v2 (rate option A): the node counts at most HITS_PER_SEC = 8 bolt hits per player per second (hunt-core bucket: 8 tokens, +8/s;
// every guard / wanderer / PvP hit takes one) and drops the rest silently. Up to 3 bolts x 10 volleys/s = 30 could land. The client fires a
// volley only when its bolts fit this mirror of the node bucket, so a counted hit is never dropped; a held volley is shown ('plasma cooling').
export const HITS_PER_SEC = 8;
export function createHitBudget({ rate = HITS_PER_SEC, now = () => Date.now() } = {}) {
  const b = { rate, tokens: rate, at: now() };
  const fill = () => { const t = now(); b.tokens = Math.min(b.rate, b.tokens + (t - b.at) / 1000 * b.rate); b.at = t; };
  b.can = n => { fill(); return b.tokens >= Math.max(1, n | 0) + 1e-6; };   // a hair stricter than the node (float), never looser
  b.take = n => { if (!b.can(n)) return false; b.tokens -= Math.max(1, n | 0); return true; };
  return b;
}
export function predictedVolley({ref,seq,round,from,nft,pos,velocity,dir,spec,count}){
 const f={x:Math.cos(pos.yaw)*Math.cos(pos.pitch),y:-Math.sin(pos.yaw)*Math.cos(pos.pitch),z:Math.sin(pos.pitch)},rt={x:Math.sin(pos.yaw),y:Math.cos(pos.yaw)},id=ref+':'+seq;
 return {id,connectionRef:ref,requestSeq:seq,round,from,nft,bolts:Array.from({length:spec.count||count},(_,i)=>{const side=(i-((spec.count||count)-1)/2)*spec.spread,delay=spec.count?0:i*.04;return {id:id+':'+i,x:pos.x+f.x*9+rt.x*side,y:pos.y+f.y*9+rt.y*side,z:pos.z+f.z*9,vx:dir.x*spec.boltSpeed+velocity.x,vy:dir.y*spec.boltSpeed+velocity.y,vz:dir.z*spec.boltSpeed+velocity.z,life:spec.life,delay,...(spec.release&&delay>0?{rel:1,side,dx:dir.x,dy:dir.y,dz:dir.z,spd:spec.boltSpeed}:{})};})};
}
// t1181 v3: anchor(item, over) → muzzle ORIGIN {x,y,z} at the release instant (over = s since release) for delayed rel bolts; velocity is never changed here.
// t1229u: OWN bolt server age is never taken below half of what this client measured since its own fire/release (one leg of the
// round trip it observed): an unsynced clock (clockOffset null → age 0) or a clamped/biased one no longer rewinds the bolt behind the
// hull. An own echo with no prediction to adopt is started at the muzzle via anchor(item, flight) + sideOf(volley, i) (no client
// timing exists for it). Server bullets, hits, damage, cooldown, life and aim are untouched — presentation only.
// t1562u: an own predicted (or already released) bolt keeps its muzzle origin and local velocity. It must not adopt a lagged
// server origin/vel or decay an offset toward that path — under boost the server pose sits behind the rendered ship, so the
// bolt appears to fly in from the bottom of the screen and catch up. Presentation only.
export function createPlasmaView({wrap,wdelta,spawn,draw,remove,impact=()=>{},anchor=()=>null,sideOf=()=>0}){
 let round=null,selfRef=null;const active=new Map(),seen=new Map(),ended=new Map();let clock=0;
 function dispose(id){const b=active.get(id);if(b){remove(b.visual);active.delete(id);}}
 function trim(map){while(map.size>2048)map.delete(map.keys().next().value);}
 function reset(r=null,ref=null){for(const id of active.keys())dispose(id);seen.clear();ended.clear();round=r;selfRef=ref;}
 function accept(v,age=0,predicted=false){
  if(!v||v.round!==round||typeof v.id!=='string'||!Array.isArray(v.bolts)||v.bolts.length<1||v.bolts.length>3)return false;
  if(v.own&&v.connectionRef!==selfRef)return false;
  if(!predicted&&seen.has(v.id))return false;
  if(!predicted){seen.set(v.id,clock);trim(seen);}
  const wanted=new Set();for(const b of v.bolts){
   if(typeof b.id!=='string'||![b.x,b.y,b.z,b.vx,b.vy,b.vz,b.life,b.delay].every(Number.isFinite)||b.life<=0||b.life>3||b.delay<0||b.delay>.2||ended.has(b.id))continue;
   wanted.add(b.id);let old=active.get(b.id);if(old&&old.nft!==v.nft){dispose(b.id);old=null;}const a=Math.max(0,age,old&&old.own&&v.own&&!predicted?Math.min(.25,old.age/2):0),flight=Math.max(0,a-b.delay);if(flight>=b.life){dispose(b.id);continue;}
   if(old&&(old.own||v.own)&&!predicted){   // t1562u: keep muzzle origin + local vel; do not slide toward a lagged server path
    const na=Math.max(a,old.delay),t=na-old.delay,tg={x:wrap(old.x+old.vx*t),y:wrap(old.y+old.vy*t),z:old.z+old.vz*t},shown=old.render;
    Object.assign(old,{age:na,predicted,volley:v.id,own:true,offset:shown?{x:wdelta(tg.x,shown.x),y:wdelta(tg.y,shown.y),z:shown.z-tg.z}:{x:0,y:0,z:0}});continue;}
   if(old&&old.released&&b.rel){const na=Math.max(a,old.delay),t=na-old.delay,tg={x:wrap(old.x+b.vx*t),y:wrap(old.y+b.vy*t),z:old.z+b.vz*t};   // t1181 v3: already released at the muzzle: keep that origin, adopt the server velocity+clock, smooth the difference (no hide, no snap)
    Object.assign(old,{vx:b.vx,vy:b.vy,vz:b.vz,age:na,predicted,volley:v.id,own:old.own||!!v.own,offset:{x:wdelta(tg.x,old.render.x),y:wdelta(tg.y,old.render.y),z:old.render.z-tg.z}});continue;}
   let ox=b.x,oy=b.y,oz=b.z,anchored=false;
   if(!old&&!predicted&&v.own&&!b.rel){const q=anchor({...b,own:true,from:v.from,side:sideOf(v,v.bolts.indexOf(b))},flight);if(q&&[q.x,q.y,q.z].every(Number.isFinite)){ox=q.x;oy=q.y;oz=q.z;anchored=true;}}   // t1229u: unpredicted own echo → muzzle
   const target={x:wrap(ox+b.vx*flight),y:wrap(oy+b.vy*flight),z:oz+b.vz*flight};
   const item={...b,...(anchored?{x:ox,y:oy,z:oz}:{}),from:v.from,own:!!v.own||!!old?.own,released:false,volley:v.id,predicted,age:a,nft:v.nft,visual:old?.visual||spawn(b,v.nft,v),offset:old?{x:wdelta(target.x,old.render.x),y:wdelta(target.y,old.render.y),z:old.render.z-target.z}:{x:0,y:0,z:0},render:old?.render||target};active.set(b.id,item);
  }
  for(const [id,b] of active)if(b.volley===v.id&&!wanted.has(id))dispose(id);
  while(active.size>512)dispose(active.keys().next().value);return true;
 }
 function release(m,age=0){   // t1181 v3: server plasma-rel = authoritative release origin (+ the bolt's unchanged velocity)
  if(!m||m.round!==round||typeof m.id!=='string'||![m.x,m.y,m.z,m.vx,m.vy,m.vz].every(Number.isFinite))return false;const b=active.get(m.id);if(!b)return false;
  const since=Math.max(0,Math.min(.25,age),b.own&&b.age>b.delay?Math.min(.25,(b.age-b.delay)/2):0);
  if(b.own){   // t1562u: own delayed bolt stays on the muzzle path; do not adopt a lagged plasma-rel origin/vel
   if(!b.released){const q=anchor(b,since);if(q&&[q.x,q.y,q.z].every(Number.isFinite)){b.x=q.x;b.y=q.y;b.z=q.z;b.offset={x:0,y:0,z:0};}}
   else if(b.render){const tg={x:wrap(b.x+b.vx*since),y:wrap(b.y+b.vy*since),z:b.z+b.vz*since};b.offset={x:wdelta(tg.x,b.render.x),y:wdelta(tg.y,b.render.y),z:b.render.z-tg.z};}
   Object.assign(b,{age:b.delay+since,released:true,serverReleased:true});return true;}
  const tg={x:wrap(m.x+m.vx*since),y:wrap(m.y+m.vy*since),z:m.z+m.vz*since},shown=b.render&&b.age>=b.delay;
  b.offset=shown?{x:wdelta(tg.x,b.render.x),y:wdelta(tg.y,b.render.y),z:b.render.z-tg.z}:{x:0,y:0,z:0};
  Object.assign(b,{x:m.x,y:m.y,z:m.z,vx:m.vx,vy:m.vy,vz:m.vz,age:b.delay+since,released:true,serverReleased:true});return true;}
 function end(m){if(m.round!==round||typeof m.id!=='string')return;const b=active.get(m.id);if(b&&m.reason==='impact')impact(m);dispose(m.id);ended.set(m.id,clock);trim(ended);}
 function reject(id){for(const [key,b] of active)if(b.volley===id)dispose(key);seen.set(id,clock);trim(seen);}
 function tick(dt){clock+=Math.max(0,dt);for(const [id,b] of active){b.age+=dt;
  if(b.rel&&!b.released&&!b.anchorTried&&b.age>=b.delay){b.anchorTried=true;const q=anchor(b,b.age-b.delay);if(q&&[q.x,q.y,q.z].every(Number.isFinite)){b.x=q.x;b.y=q.y;b.z=q.z;b.offset={x:0,y:0,z:0};b.released=true;}}   // null (peer unknown) → stays visible on its current path until plasma-rel
  const t=Math.max(0,b.age-b.delay);if(t>=b.life){dispose(id);continue;}const k=Math.exp(-Math.max(0,dt)/.06);b.offset.x*=k;b.offset.y*=k;b.offset.z*=k;b.render={x:wrap(b.x+b.vx*t+b.offset.x),y:wrap(b.y+b.vy*t+b.offset.y),z:b.z+b.vz*t+b.offset.z};draw(b.visual,b.render,b,b.age>=b.delay,dt);}
  for(const map of [seen,ended])for(const [id,at] of map)if(clock-at>10)map.delete(id);
 }
 return {reset,accept,release,end,reject,tick,clearPredictions(){for(const [id,b] of active)if(b.predicted)dispose(id);},get size(){return active.size;},inspect:()=>[...active.values()].map(b=>({id:b.id,predicted:b.predicted,x:b.x,y:b.y,z:b.z,vx:b.vx,vy:b.vy,vz:b.vz,age:b.age,delay:b.delay,rel:!!b.rel,released:!!b.released,own:!!b.own,render:b.render&&{...b.render},visible:b.age>=b.delay}))};
}
