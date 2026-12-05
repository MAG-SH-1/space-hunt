// t1122: protocol-2 session authority; monotonic clocks, torus distance, bounded evidence.
import { performance } from 'node:perf_hooks';
import { randomBytes } from 'node:crypto';
export const monoNow = () => performance.now();
export const finite = v => typeof v === 'number' && Number.isFinite(v);
export function newAuthority(p, now = monoNow()) {
  p.authority = { epoch: randomBytes(12).toString('hex'), ref:randomBytes(6).toString('hex'), seq: 0, at: now, credit: 100, anchor: {x:p.x,y:p.y,z:p.z},
    risk: 0, riskAt: now, evidence: [], reportAt: -Infinity, msg: {n:160,at:now}, action:{n:40,at:now}, vx:0,vy:0,vz:0, events:{n:8,at:now}, track:[{t:now,x:p.x,y:p.y,z:p.z}] };   // t1229s: track = velocity baseline
  return p.authority;
}
export function budget(b, rate, max, now) { b.n=Math.min(max,b.n+Math.max(0,now-b.at)*rate/1000);b.at=now;if(b.n<1)return false;b.n--;return true; }
export function noteRisk(p, code, weight=1, now=monoNow(), log=()=>{}, details={}) {
  const a=p.authority;if(!a)return;
  a.risk=Math.max(0,a.risk-(now-a.riskAt)/3000);a.riskAt=now;a.risk=Math.min(100,a.risk+weight);
  const last=a.evidence.at(-1);
  if(last?.code===code && now-last.at<1000)last.count=Math.min(9999,last.count+1);
  else {a.evidence.push({code,at:Math.round(now),count:1});if(a.evidence.length>16)a.evidence.shift();}
  if(a.onEvent && budget(a.events,4,8,now)){try{a.onEvent({reason:code,observed:details.observed??null,allowed:details.allowed??null,action:'reject-message',softScore:Math.round(a.risk*10)/10});}catch{}}
  // Evidence only, no automatic ban/cap/economic penalty. One flag is never a verdict.
  if(a.risk>=12 && now-a.reportAt>=30000){a.reportAt=now;log('[integrity] conn='+p.cid+' '+code+' score='+Math.round(a.risk)+' signals='+a.evidence.length);}
}
export function protocol(p,m,now=monoNow(),log=()=>{}) {
  const a=p.authority || newAuthority(p,now);
  if(!budget(a.msg,100,160,now)){noteRisk(p,'message-rate',.1,now,log,{observed:Math.round(a.msg.n*100)/100,allowed:1});return false;}
  if(m.epoch!==a.epoch){noteRisk(p,'connection-epoch',.5,now,log,{observed:0,allowed:1});return false;}
  if(!Number.isSafeInteger(m.seq)||m.seq<1){noteRisk(p,'invalid-sequence',.5,now,log);return false;}
  if(m.seq<=a.seq){noteRisk(p,'replayed-sequence',.5,now,log,{observed:m.seq,allowed:a.seq+1});return false;}
  a.seq=m.seq;
  if(m.t!=='state' && !budget(a.action,30,40,now)){noteRisk(p,'action-rate',.2,now,log,{observed:Math.round(a.action.n*100)/100,allowed:1});return false;}
  return true;
}
export function speedLimit(p, stats, spectatorMult=9) {
  // Actual client terminal speed: diagonal turbo thrust 600*sqrt(2), damping 1.1/s.
  return 600*Math.SQRT2/1.1*(p.role==='spectator'?spectatorMult:stats.speedMult)*1.12;
}
export function movement(p,m,{C,stats,now=monoNow(),pinned=false,log=()=>{}}) {
  const a=p.authority || newAuthority(p,now);
  if(![m.x,m.y,m.z,m.yaw,m.pitch].every(finite) || Math.abs(m.x)>C.L*2 || Math.abs(m.y)>C.L*2 || Math.abs(m.z)>C.Z_SOFT+3000 || Math.abs(m.pitch)>Math.PI/2+.1 || Math.abs(m.yaw)>1e6){noteRisk(p,'invalid-position',3,now,log);return false;}
  // Server resets the anchor only at an authoritative spawn/handover, never from a client request.
  const dt=Math.max(0,now-a.at), vmax=speedLimit(p,stats,C.SPECTATOR_SPEED);
  const available=Math.min(vmax*4+100,a.credit+vmax*dt/1000), jitter=vmax*.25+60; a.at=now;
  const distance=Math.hypot(C.wdelta(a.anchor.x,m.x),C.wdelta(a.anchor.y,m.y),m.z-a.anchor.z);
  if((pinned && distance>2) || distance>available+1){a.credit=Math.min(jitter,available);noteRisk(p,'movement-envelope',distance>vmax*5?3:.5,now,log,{observed:Math.round(distance),allowed:Math.round(available)});return false;}
  a.credit=Math.min(jitter,Math.max(0,available-distance));
  a.anchor={x:C.wrap(m.x),y:C.wrap(m.y),z:m.z};Object.assign(p,a.anchor,{yaw:m.yaw,pitch:m.pitch});
  shipVelocity(a,C,vmax,now);return true;
}
// t1229s: ship velocity (added to own bolts, used by guard lead-aim) from a bounded track of ACCEPTED anchors, separate from the
// per-packet envelope anchor. Old code divided the LAST packet's step by max(50 ms, dt): a forced fire-state 1–40 ms after a periodic
// state, or continuous 20–40 ms states, collapsed the velocity to a fraction of the real one. Rules (spans by server arrival time):
//  1) newest sample with span 45–500 ms → chord (continuous 20–40 ms packets always have one → never stale);
//  2) else oldest sample with span 30–45 ms → chord;
//  3) else only an older sample (stall/long stop; ≤ 1 such sample is kept) → average over that gap (a stopped ship → 0);
//  4) else (< 30 ms of track since spawn/reset) → keep the previous estimate (0 after an authoritative reset).
// |v| ≤ vmax (the same cap as before). Envelope, credit, accept/reject and the anchor are bit-identical to the old movement().
// Known limit (also in base): order-preserving bunched arrivals (TCP stall/jitter) distort any arrival-time estimate; still ≤ vmax.
export const VEL_WIN_MIN=45, VEL_WIN_SHORT=30, VEL_WIN_MAX=500, VEL_TRACK=24;
export function resetVelocity(a,p,now){a.vx=a.vy=a.vz=0;a.track=[{t:now,x:p.x,y:p.y,z:p.z}];}
function shipVelocity(a,C,vmax,now){
  let h=Array.isArray(a.track)?a.track:(a.track=[]);if(h.length&&h.at(-1).t>now)h.length=0;   // monotonic guard
  const s1={t:now,x:a.anchor.x,y:a.anchor.y,z:a.anchor.z};h.push(s1);
  while(h.length>VEL_TRACK||(h.length>2&&now-h[1].t>VEL_WIN_MAX))h.shift();
  let s0=null;
  for(let i=h.length-2;i>=0;i--){const sp=now-h[i].t;if(sp>=VEL_WIN_MIN&&sp<=VEL_WIN_MAX){s0=h[i];break;}}
  if(!s0)for(let i=0;i<h.length-1;i++){const sp=now-h[i].t;if(sp>=VEL_WIN_SHORT&&sp<VEL_WIN_MIN){s0=h[i];break;}}
  if(!s0&&h.length>1&&now-h[0].t>VEL_WIN_MAX)s0=h[0];
  if(!s0)return;
  const e=(now-s0.t)/1000;let vx=C.wdelta(s0.x,s1.x)/e,vy=C.wdelta(s0.y,s1.y)/e,vz=(s1.z-s0.z)/e;const m=Math.hypot(vx,vy,vz);
  if(m>vmax){vx*=vmax/m;vy*=vmax/m;vz*=vmax/m;}
  a.vx=vx;a.vy=vy;a.vz=vz;
}
export function spawnPosition(C,n) {
  const r=C.rngFor('spawn|'+n.address), base=Math.max(150,Math.min(190,(n.size||2)*11*7));
  const radius=n.type==='eye'?154*8:base, pr=radius+52+r()*30, a=r()*Math.PI*2,e=(r()-.3)*.35;
  return {x:C.wrap(n.x+Math.cos(a)*pr*Math.cos(e)),y:C.wrap(n.y+Math.sin(a)*pr*Math.cos(e)),z:n.z+Math.sin(e)*pr};
}
// Relative segment sweep avoids tunnelling and works across either torus seam.
export function segmentDistance(C,b,dx,dy,dz,q) {
  const x=C.wdelta(b.x,q.x),y=C.wdelta(b.y,q.y),z=q.z-b.z,l=dx*dx+dy*dy+dz*dz;
  const t=l?Math.max(0,Math.min(1,(x*dx+y*dy+z*dz)/l)):0;
  return Math.hypot(x-dx*t,y-dy*t,z-dz*t);
}

// Same oriented Box3 slab test as the shipped client segHitsShip; no client-supplied hitbox/scale.
// t1364u: zone = (box ± pad) × C.HIT_ZONE_MULT about the hull centre (linear ×2) — same as client segHitsShip.
export function shipSegmentHit(C,b,dx,dy,dz,p,box,pad=1.5,mult=(C&&C.HIT_ZONE_MULT)||1) {
  const yaw=p.yaw||0,pitch=p.pitch||0,cp=Math.cos(pitch),fx=Math.cos(yaw)*cp,fy=-Math.sin(yaw)*cp,fz=Math.sin(pitch),h=Math.hypot(fx,fy)||1e-12;
  const basis=[[-fy/h,fx/h,0],[-fz*fx/h,-fz*fy/h,h],[-fx,-fy,-fz]];
  const rel=[C.wdelta(p.x,b.x),C.wdelta(p.y,b.y),b.z-p.z],delta=[dx,dy,dz];let t0=0,t1=1;
  for(let k=0;k<3;k++){const axis=basis[k],a=axis[0]*rel[0]+axis[1]*rel[1]+axis[2]*rel[2],d=axis[0]*delta[0]+axis[1]*delta[1]+axis[2]*delta[2],lo=(box.min[k]-pad)*mult,hi=(box.max[k]+pad)*mult;
    if(Math.abs(d)<1e-9){if(a<lo||a>hi)return false;continue;}let ta=(lo-a)/d,tb=(hi-a)/d;if(ta>tb)[ta,tb]=[tb,ta];t0=Math.max(t0,ta);t1=Math.min(t1,tb);if(t0>t1)return false;
  }return true;
}
