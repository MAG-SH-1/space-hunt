// Persistent-sector copy of live/hunt-combat.mjs (live file untouched). Only addition: state() exposes guards/bullets for the node state hash.
// t1122: headless server projectile/guard simulation. Client packets cannot apply damage or kills.
import { createRequire } from 'node:module';
import { segmentDistance, shipSegmentHit, monoNow, speedLimit } from './live/hunt-authority.mjs';
import { clampFireDir, TOUCH_LOCK_MAX, BASE_SLACK } from './live/3d/aim-assist.mjs';
const require=createRequire(import.meta.url), C=require('./live/3d/cosmos.js'), CAT=require('./live/nft-ships/catalog.json'), HB=require('./live/hunt-hull-boxes.json');
// t1358u: хит-сфера стража Wardspike (клада и бродячего) = 3d/guard-ships.js GUARD_HIT_R; было 9 при диагонали корпуса 10.81, стало 14.38 при 17.27.
const GUARD_HIT_R=14.38;
// t1364u: зона поражения стража ×2 (радиус); GUARD_HIT_R остаётся геометрией t1358, размер модели не меняется.
const GUARD_HIT_ZONE=GUARD_HIT_R*(C.HIT_ZONE_MULT||1);
const styles={short_bolt:.92,long_lance:1.12,orb:.95,twin_stream:1,arc_wave:1,ring:1,ghost_trail:1.05,shell:.9,fork:1.06,needle:1.1};
// t1381u: жизнь заряда = C.R_HIT / скорость заряда корпуса (было .7×стиль ≈ 420) → любой корпус долетает до R_HIT 1200; стиль только удлиняет (max 1).
export function weaponStats(nft=0){
 const s=CAT.ships.find(s=>s.id===nft)||CAT.base,sh=s.shot||{},bs=600*Math.max(.9,Math.min(1.1,1+(s.speed-100)*.003));
 return {speedMult:s.speed/100,dmg:Math.min(C.DMG_PLAYER*2,Math.max(1,Math.round(C.DMG_PLAYER*s.weapon/100))),boltSpeed:bs,life:C.R_HIT/bs*Math.max(1,styles[sh.style]||.92),
 count:(['twin_stream','fork'].includes(sh.style)||sh.shape==='dual_sphere')?2:0,spread:sh.shape==='dual_sphere'?4.4:sh.style==='fork'?3.2:sh.style==='twin_stream'?2.4:.9};
}
const move=(g,target,speed,dt)=>{const x=C.wdelta(g.x,target.x),y=C.wdelta(g.y,target.y),z=target.z-g.z,d=Math.hypot(x,y,z),k=d?Math.min(1,speed*dt/d):0;g.x=C.wrap(g.x+x*k);g.y=C.wrap(g.y+y*k);g.z+=z*k;};
export function createCombat({room,live,safe,emit,send,damage,guardHit,roamHit,note=()=>{},now=monoNow,rnd=Math.random}){
 let guards=new Map(),bullets=[],at=now(),snapshotAt=-Infinity,session=null;
 // t2721: log-only bolt-vs-guard trace (hash-neutral: pure reads, WeakMap keyed by the bolt object, never part of state/events)
 const near=new WeakMap(),far=new WeakMap(),r1=v=>Math.round(v);
 function sync(){
  if(session!==room.session){for(const b of bullets)finish(b,'cancelled');guards.clear();bullets=[];session=room.session;at=now();}
  for(const a of guards.keys())if(!room.treasures.has(a))guards.delete(a);
  for(const [a,t] of room.treasures){
   if(t.coins<=0||t.guards<=0){guards.delete(a);continue;}
   if(guards.has(a)){const e=guards.get(a);e.t=t;if(e.list.length===t.guards)continue;if(e.list.length>t.guards){e.list.length=t.guards;continue;}}
   const n=room.world?.byAddr[a];if(!n)continue;
   const r=C.rngFor('lootpos|'+a),ang=r()*Math.PI*2,el=(r()-.5)*.6,off={x:Math.cos(ang)*Math.cos(el)*480,y:Math.sin(ang)*Math.cos(el)*480,z:Math.sin(el)*480};
   const rr=C.guardPatrolRadius(t),list=Array.from({length:t.guards},(_,i)=>{const angle=i/t.guards*Math.PI*2,jit=C.rngFor(a+i)()*Math.PI*2;
    return {x:C.wrap(n.x+off.x+Math.cos(angle)*rr),y:C.wrap(n.y+off.y+Math.sin(angle)*rr),z:n.z+off.z,slot:i,jit,cd:rnd()*C.GUARD_FIRE,target:null};});  // t1433u B: случайная фаза 0…GUARD_FIRE
   const old=guards.get(a);if(old){for(let i=0;i<Math.min(old.list.length,list.length);i++)list[i]=old.list[i];}
   guards.set(a,{n,t,list,off,rot:old?.rot||0,rr:old?.rr||rr});
  }
 }
 function plan(p){const a=p.authority;if(!a.volleyCounts){a.volleyIndex=0;a.volleyCounts=Array.from({length:64},()=>1+Math.floor(rnd()*3));}return {start:a.volleyIndex,counts:a.volleyCounts.slice()};}
 function finish(b,reason,q=null){if(b.id)emit({t:'plasma-end',id:b.id,round:b.round,reason,x:q?.x??b.x,y:q?.y??b.y,z:q?.z??b.z});}
 function fire(p,m){
  sync();plan(p);sample(p);if(m.volleyIndex!==p.authority.volleyIndex)return false;const spec=weaponStats(p.nft),d=Math.hypot(m.dx,m.dy,m.dz);if(!Number.isFinite(d)||d<.5||d>1.5)return false;
  // t1509u: clamp shot dir to the nose cone. Eligible (sign-in phone/tablet) gets the wider lock budget
  // so lead-aim is not clipped; a PC session cannot claim touch to widen this.
  const maxA = p.firePlat === 'touch' ? TOUCH_LOCK_MAX : BASE_SLACK;
  const clamped = clampFireDir({ dx: m.dx, dy: m.dy, dz: m.dz, yaw: p.yaw, pitch: p.pitch, maxAngle: maxA });
  const dir=clamped.dir,rt={x:Math.sin(p.yaw),y:Math.cos(p.yaw)},a=p.authority;
  const count=spec.count||a.volleyCounts[0],stamp=now(),id=a.ref+':'+m.seq,volley=[];
  if(bullets.filter(b=>b.owner===p).length+count>40)return false;
  a.volleyIndex++;a.volleyCounts.shift();const refill=1+Math.floor(rnd()*3);a.volleyCounts.push(refill);
  const f={x:Math.cos(p.yaw)*Math.cos(p.pitch),y:-Math.sin(p.yaw)*Math.cos(p.pitch),z:Math.sin(p.pitch)};
  for(let i=0;i<count;i++){const side=(i-(count-1)/2)*spec.spread;
   const bolt={id:id+':'+i,round:room.session,owner:p,epoch:a.epoch,x:C.wrap(p.x+f.x*9+rt.x*side),y:C.wrap(p.y+f.y*9+rt.y*side),z:p.z+f.z*9,
    vx:dir.x*spec.boltSpeed+a.vx,vy:dir.y*spec.boltSpeed+a.vy,vz:dir.z*spec.boltSpeed+a.vz,life:spec.life,age:0,delay:spec.count?0:i*.04,dmg:spec.dmg,at:stamp};
   // t1181 v3: a delayed bolt (2nd/3rd of a burst) is re-ORIGINED at the owner's muzzle at release; vx/vy/vz/life/dmg stay exactly as above.
   if(bolt.delay>0)Object.assign(bolt,{rel:1,side,dx:dir.x,dy:dir.y,dz:dir.z,spd:spec.boltSpeed});
   bullets.push(bolt);volley.push({id:bolt.id,x:bolt.x,y:bolt.y,z:bolt.z,vx:bolt.vx,vy:bolt.vy,vz:bolt.vz,life:bolt.life,delay:bolt.delay,...(bolt.rel?{rel:1,side,dx:dir.x,dy:dir.y,dz:dir.z,spd:spec.boltSpeed}:{})});}
  emit({t:'plasma',id,connectionRef:a.ref,requestSeq:m.seq,round:room.session,from:p.address,nft:p.nft||0,serverAt:stamp,bolts:volley});
  send(p,{t:'plasma-plan',index:a.volleyIndex+63,count:refill});return true;
 }
 function enemyFire(source,target,kind,meta={},j=null,delay=0){
  sync();if(!live(target)||!target.joined)return;
  if(bullets.filter(b=>b.target===target).length>=40)return;
  const d=C.dist(source,target),tf=d/260,a=target.authority||{},v={x:C.wdelta(source.x,target.x)+(a.vx||0)*tf*.6,y:C.wdelta(source.y,target.y)+(a.vy||0)*tf*.6,z:target.z-source.z+(a.vz||0)*tf*.6};
  const l=Math.hypot(v.x,v.y,v.z)||1,J=j||[(rnd()-.5)*.16,(rnd()-.5)*.16,(rnd()-.5)*.16];
  v.x=v.x/l+J[0];v.y=v.y/l+J[1];v.z=v.z/l+J[2];const length=Math.hypot(v.x,v.y,v.z)||1;
  const b={target,kind,source,x:source.x,y:source.y,z:source.z,vx:v.x/length*260,vy:v.y/length*260,vz:v.z/length*260,age:0,life:(C.AGGRO_RADIUS+150)/260,delay,dmg:C.DMG_GUARD};
  bullets.push(b);
  // Same visual path for target and observers; never a client damage command.
  emit({t:'npc-fire',kind,target:target.address,...meta,x:b.x,y:b.y,z:b.z,vx:b.vx,vy:b.vy,vz:b.vz,in:Math.round(delay*1000)});
 }
 function snap(p){const list=[];for(const [address,e] of guards){if(C.dist(p,e.n)>6200)continue;list.push({address,guards:e.list.map((g,i)=>({i,x:g.x,y:g.y,z:g.z,target:g.target}))});}return list;}
 // t1181 v3: ORIGIN ONLY. Muzzle at the release instant = newest accepted state moved to that instant (|Δt| ≤ 0.25 s) with a
 // ship velocity measured over ≥80 ms of accepted states (pose estimate only; it is never added to the projectile) + nose 9 + side.
 // Invalid owner → no release here; the unchanged base check below cancels the bolt exactly as before.
 const track=new WeakMap();
 function sample(p){const a=p?.authority;if(!a||!Number.isFinite(a.at))return;let h=track.get(p);if(!h){h=[];track.set(p,h);}const l=h.at(-1);if(l&&l.t===a.at&&l.x===p.x&&l.y===p.y&&l.z===p.z)return;if(l&&l.t===a.at)h.pop();h.push({t:a.at,x:p.x,y:p.y,z:p.z});if(h.length>8)h.shift();}
 function pose(p,at){const h=track.get(p)||[],s1=h.at(-1)||{t:p.authority.at,x:p.x,y:p.y,z:p.z},a=p.authority;let v={x:a.vx||0,y:a.vy||0,z:a.vz||0};
  for(let i=h.length-2;i>=0;i--){const s0=h[i],dt=(s1.t-s0.t)/1000;if(dt>=.08&&dt<=.5){v={x:C.wdelta(s0.x,s1.x)/dt,y:C.wdelta(s0.y,s1.y)/dt,z:(s1.z-s0.z)/dt};break;}}
  const lim=speedLimit(p,weaponStats(p.nft)),m=Math.hypot(v.x,v.y,v.z);if(m>lim){v.x*=lim/m;v.y*=lim/m;v.z*=lim/m;}
  const k=Math.max(-.25,Math.min(.25,(at-s1.t)/1000));return {x:C.wrap(s1.x+v.x*k),y:C.wrap(s1.y+v.y*k),z:s1.z+v.z*k};}
 function release(b,stamp,rest){const p=b.owner;b.released=true;
  if(!p||!live(p)||p.authority?.epoch!==b.epoch||!p.joined)return;
  sample(p);const at=stamp-rest*1000,q=pose(p,at),f={x:Math.cos(p.yaw)*Math.cos(p.pitch),y:-Math.sin(p.yaw)*Math.cos(p.pitch),z:Math.sin(p.pitch)},rt={x:Math.sin(p.yaw),y:Math.cos(p.yaw)};
  b.x=C.wrap(q.x+f.x*9+rt.x*b.side);b.y=C.wrap(q.y+f.y*9+rt.y*b.side);b.z=q.z+f.z*9;
  emit({t:'plasma-rel',id:b.id,round:b.round,from:p.address,serverAt:at,x:b.x,y:b.y,z:b.z,vx:b.vx,vy:b.vy,vz:b.vz});}
 function step(){
  const stamp=now();sync();let dt=Math.max(0,Math.min(.25,(stamp-at)/1000));at=stamp;
  if(!room.world||!room.peers.size||!['hunt','extract'].includes(room.phase)){for(const b of bullets)finish(b,'cancelled');bullets=[];return;}
  const hunters=[...room.peers.values()].filter(live),active=hunters.filter(p=>!safe(p));for(const p of hunters)sample(p);
  for(const e of guards.values()){
   // t1426u: патруль — все стражи одного клада равномерно на круге, одна ω, нос по касательной.
   // С агро — прежняя погоня (t1381 дальность, t1405 зигзаг, t1407 стойка). Потом возврат в свой слот.
   const rr=e.rr||C.guardPatrolRadius(e.t);e.rr=rr;
   e.rot+=dt*C.guardPatrolOmega(rr);
   const near=active.some(p=>C.dist(p,e.n)<6200);
   for(let i=0;i<e.list.length;i++){
    const g=e.list[i];g.slot=i;let target=null,best=C.AGGRO_RADIUS;
    if(near){for(const p of active){const d=C.dist(g,p);if(d<=best){best=d;target=p;}}}
    g.target=target?.address||null;
    if(target){const p=C.guardChasePose(i,e.list.length,stamp/1000,g.jit,C.GUARD_SPEED);
     move(g,{x:C.wrap(target.x+p.x),y:C.wrap(target.y+p.y),z:target.z+p.z},C.GUARD_SPEED,dt);
     g.cd-=dt;if(g.cd<=0){enemyFire(g,target,'guard',{address:e.n.address,i});g.cd=C.GUARD_FIRE*(.8+rnd()*.4);}
    }else{const p=C.guardPatrolPose(e.n.x+e.off.x,e.n.y+e.off.y,e.n.z+e.off.z,i,e.list.length,e.rot,rr);
     const d=Math.hypot(C.wdelta(g.x,p.x),C.wdelta(g.y,p.y),p.z-g.z);
     if(d<6){g.x=C.wrap(p.x);g.y=C.wrap(p.y);g.z=p.z;}
     else move(g,p,C.GUARD_SPEED,dt);
     /* t1433u B: вне дальности cd не сбрасываем — фаза сохраняется */}
   }
  }
  // Sweep each projectile once. One hit consumes it; no message can duplicate a reward/hit.
  const keep=[];
  for(const b of bullets){
   // Player bolts start at their accepted server timestamp, not the prior tick.
   let elapsed=b.owner?Math.max(0,Math.min(.25,(stamp-b.at)/1000)):dt;if(b.owner)b.at=stamp;
   const pending=Math.min(elapsed,b.delay);b.delay-=pending;elapsed-=pending;
   if(elapsed<=0){keep.push(b);continue;}
   if(b.rel&&!b.released)release(b,stamp,elapsed);
   const flight=Math.max(0,Math.min(elapsed,b.life-b.age));if(!flight)continue;b.age+=flight;
   const dx=b.vx*flight,dy=b.vy*flight,dz=b.vz*flight;let hit=false;
   if(b.target){const p=b.target;
    if(!live(p)||!p.joined)continue;
    // Model-derived oriented hull box + the same HB_PAD as the shipped client.
    if(!safe(p)&&C.dist(p,b.source)<=C.R_HIT && shipSegmentHit(C,b,dx,dy,dz,p,HB.boxes[p.nft||0]||HB.boxes[0],HB.pad)){damage(p,b.dmg,b.kind);hit=true;}
   }else{
    const p=b.owner;if(!live(p)||p.authority?.epoch!==b.epoch||!p.joined){finish(b,'cancelled');continue;}
    if(!safe(p)){
     outer:for(const [address,e] of guards)for(let i=0;i<e.list.length;i++){const dd=C.dist(p,e.list[i]);if(dd<=C.R_HIT){const sd=segmentDistance(C,b,dx,dy,dz,e.list[i]);
      if(sd<=GUARD_HIT_ZONE){b.impact=e.list[i];const killed=guardHit(p,address,i,b.dmg);if(killed)e.list.splice(i,1);hit=true;break outer;}
      const q=near.get(b);if(!q||sd<q.sd)near.set(b,{sd,dd,address,i,jackpot:!!e.t.jackpot,g:{x:e.list[i].x,y:e.list[i].y,z:e.list[i].z},s:{x:p.x,y:p.y,z:p.z}});}
      else{const q=far.get(b);if(!q||dd<q.dd)far.set(b,{dd,address,i,jackpot:!!e.t.jackpot,g:{x:e.list[i].x,y:e.list[i].y,z:e.list[i].z},s:{x:p.x,y:p.y,z:p.z}});}}
     if(!hit)for(const o of room.roamers||[])if(!o.deadUntil && C.dist(p,o)<=C.R_HIT && segmentDistance(C,b,dx,dy,dz,o)<=GUARD_HIT_ZONE){b.impact=o;roamHit(p,o.k,b.dmg);hit=true;break;}
    }else if(!near.has(b)){for(const [address,e] of guards)for(let i=0;i<e.list.length;i++)if(C.dist(p,e.list[i])<=C.R_HIT){near.set(b,{selfSafe:true,sd:Infinity,dd:C.dist(p,e.list[i]),address,i,jackpot:!!e.t.jackpot,g:{x:e.list[i].x,y:e.list[i].y,z:e.list[i].z},s:{x:p.x,y:p.y,z:p.z}});break;}}
    if(!hit && !(C.safeFor(room.world,p,p.address,C.SAFE_RADIUS)?.isEye))for(const victim of hunters)if(victim!==p && live(victim)&&!safe(victim)&&C.dist(p,victim)<=C.R_HIT && shipSegmentHit(C,b,dx,dy,dz,victim,HB.boxes[victim.nft||0]||HB.boxes[0],HB.pad)){b.impact=victim;damage(victim,C.PVP_DMG,p.address,p);hit=true;break;}
   }
   if(!hit && b.owner && b.age>=b.life){const q=near.get(b),fq=far.get(b);if(!q&&fq&&fq.dd<4000)note('guard-pass',{a:b.owner.address,chest:fq.address,i:fq.i,jackpot:fq.jackpot,why:'range',d:r1(fq.dd),max:C.R_HIT,gp:[r1(fq.g.x),r1(fq.g.y),r1(fq.g.z)],sp:[r1(fq.s.x),r1(fq.s.y),r1(fq.s.z)]});
    if(q&&(q.selfSafe||q.sd<400))note('guard-pass',{a:b.owner.address,chest:q.address,i:q.i,jackpot:q.jackpot,why:q.selfSafe?'selfSafe':'geometry',sd:r1(q.sd),zone:r1(GUARD_HIT_ZONE),d:r1(q.dd),gp:[r1(q.g.x),r1(q.g.y),r1(q.g.z)],sp:[r1(q.s.x),r1(q.s.y),r1(q.s.z)]});}
   if(hit)finish(b,'impact',b.impact);else if(b.age>=b.life)finish(b,'expired');
   if(!hit && b.age<b.life){b.x=C.wrap(b.x+dx);b.y=C.wrap(b.y+dy);b.z+=dz;keep.push(b);}
  }
  bullets=keep;
  if(stamp-snapshotAt>=250){snapshotAt=stamp;for(const p of room.peers.values())send(p,{t:'guard-snap',list:snap(p)});}
 }
 return {plan,fire,step,enemyFire,snap,state:()=>({guards:[...guards.entries()].map(([a,e])=>({a,rot:e.rot,rr:e.rr,off:e.off,list:e.list.map(g=>({x:g.x,y:g.y,z:g.z,slot:g.slot,jit:g.jit,cd:g.cd,target:g.target}))})),bullets:bullets.map(b=>({id:b.id,kind:b.kind,owner:b.owner?b.owner.address:null,target:b.target?b.target.address:null,source:b.source&&b.source.address||null,x:b.x,y:b.y,z:b.z,vx:b.vx,vy:b.vy,vz:b.vz,age:b.age,life:b.life,delay:b.delay,dmg:b.dmg,at:b.at,rel:b.rel,released:b.released})),at,snapshotAt,session}),stats:()=>({guards:[...guards.values()].reduce((s,e)=>s+e.list.length,0),bullets:bullets.length}),clear(){for(const b of bullets)finish(b,'cancelled');guards.clear();bullets=[];session=null;at=now();}};
}
