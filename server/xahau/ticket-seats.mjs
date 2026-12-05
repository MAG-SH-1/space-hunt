// Paid seat identity is a logical round, not WS count, alive count, NFT count or transient seed alias.
import{randomUUID}from'node:crypto';import{durableJson,readJournal}from'./durable-json.mjs';
export const SEAT_LIMIT=16;
export function createTicketSeats({file=null,now=Date.now}={}){
 const round=()=>({id:randomUUID(),aliases:[],started:false,closed:false,meta:null});const loaded=readJournal(file);let initialized=!!loaded;let s=loaded||{v:1,activated:now(),current:round(),next:round(),receipts:{}};if(s.v!==1||!s.current?.id||!s.next?.id||!Array.isArray(s.current.aliases)||!Array.isArray(s.next.aliases)||!s.receipts||Array.isArray(s.receipts)||typeof s.receipts!=='object'||Object.entries(s.receipts).some(([tx,x])=>!x||x.tx!==tx||!x.round||!x.payer||!x.address||!/^\d+$/.test(String(x.drops))||!['accepted','consumed','refund-required','refunded'].includes(x.status)))throw Error('Invalid seat journal');let poisoned=false;let interrupted=s.current.started&&!s.current.closed;
 function commit(fn){if(poisoned)throw Error('Seat journal requires recovery');const copy=structuredClone(s),result=fn(copy);try{durableJson(file,copy);}catch(e){poisoned=true;throw e;}s=copy;initialized=true;return result;}
 function advance(){commit(c=>{c.current.closed=true;c.current=c.next;c.next=round();});interrupted=false;}
 const held=(r,state=s)=>Object.values(state.receipts).filter(x=>x.round===r&&['accepted','consumed'].includes(x.status));
 const target=k=>k==='next'?s.next.id:s.current.id;
 const view=(kind='ticket',address=null)=>{const r=target(kind),rows=held(r),own=rows.find(x=>x.address===address);return{seatLimit:SEAT_LIMIT,paidSeats:rows.length,available:Math.max(0,SEAT_LIMIT-rows.length),full:rows.length>=SEAT_LIMIT,round:r,kind,own:!!own,recovery:interrupted};};
 function enroll(kind,session){if(poisoned||interrupted)throw Error('Seat recovery required');const r=target(kind);if(kind!=='next'&&s.current.started)throw Error('Payment window closed');if(!session||!s.current.aliases.includes(session))throw Error('Unknown invoice round');return r;}
 function claim(rec,{rejectReason=null}={}){if(!rec?.validatedTicket||!rec.seatRound||!rec.tx||!rec.payer||!rec.address||!/^\d+$/.test(String(rec.drops)))return{status:'legacy-review',reason:'unclassified-receipt'};const prior=s.receipts[rec.tx];if(prior){if(prior.payer!==rec.payer||prior.drops!==String(rec.drops)||prior.round!==rec.seatRound)throw Error('Receipt identity mismatch');return structuredClone(prior);}
 return commit(c=>{const r=rec.seatRound,known=[c.current,c.next].find(x=>x.id===r),rows=held(r,c),duplicate=rows.some(x=>x.address===rec.address);let reason=rejectReason;if(!reason&&(!known||known.closed||known.started||interrupted))reason='missed-window';else if(!reason&&duplicate)reason='already-paid';else if(!reason&&rows.length>=SEAT_LIMIT)reason='sector-full';const x={tx:rec.tx,payer:rec.payer,address:rec.address,drops:String(rec.drops),round:r,session:rec.session,kind:rec.kind,uuid:rec.uuid,poolProof:rec.poolProof||null,owner:rec.owner||null,at:now(),status:reason?'refund-required':'accepted',reason};c.receipts[rec.tx]=x;return structuredClone(x);});}
 return{file,view,enroll,claim,lookup:tx=>s.receipts[tx]?structuredClone(s.receipts[tx]):null,
 bind(session,meta){if(s.current.aliases.includes(session))return;commit(c=>{c.current.aliases.push(session);if(c.current.aliases.length>64)c.current.aliases.shift();c.current.meta=meta;});},
 restore(){return{meta:s.current.meta,session:s.current.aliases.at(-1),recovery:interrupted,current:held(s.current.id).map(x=>({...x,seatRound:x.round,validatedTicket:true,admitted:x.status==='consumed'})),next:held(s.next.id).map(x=>({...x,seatRound:x.round,validatedTicket:true,admitted:false}))};},
 start(){commit(c=>{c.current.started=true;for(const x of Object.values(c.receipts))if(x.round===c.current.id&&x.status==='accepted')x.status='consumed';});},
 advance,
 // Called only before the first world is reconstructed, after the financial desk has restored its journals. This rotates admission identity, NOT bank settlement or crash compensation. Old receipts/debts/holds are not erased.
 recoverInterrupted(){if(!interrupted)return false;if(!s.current.started||s.current.closed||s.next.started||s.next.closed)throw Error('Invalid interrupted-round recovery');advance();return true;},
 // t1331u H5: Xaman-return wait deadline of an accepted (not yet consumed) seat; survives a restart. Wall-clock ms; no money field is touched.
 wait(tx,until){const x=s.receipts[tx];until=Math.floor(Number(until));if(!x||x.status!=='accepted'||!Number.isFinite(until)||until<=0)return false;if(x.waitUntil===until)return true;commit(c=>{c.receipts[tx].waitUntil=until;});return true;},
 release(tx,reason){return commit(c=>{const x=c.receipts[tx];if(!x||x.status==='consumed')return false;if(x.status==='accepted'){x.status='refund-required';x.reason=reason;}return x.status==='refund-required';});},
 refunded(tx){commit(c=>{const x=c.receipts[tx];if(x?.status==='refund-required')x.status='refunded';});},
 pendingRefunds:()=>Object.values(s.receipts).filter(x=>x.status==='refund-required').map(x=>({...x,seatRound:x.round,validatedTicket:true})),
 openRounds:()=>({current:{id:s.current.id,started:!!s.current.started},next:{id:s.next.id},recovery:interrupted}),   // t1274u: where a late receipt is carried
 get initialized(){return initialized;},get poisoned(){return poisoned;},get recovery(){return interrupted;}
 };
}
