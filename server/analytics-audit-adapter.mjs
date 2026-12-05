// Integration adapter only: preserve original append-only audit exactly; dedup observation callbacks for analytics.
// Dedup keys are one-way hashes, bounded in RAM, never written to analytics or returned to viewers.
import {createHash} from 'node:crypto';
export function analyticsAuditTap(analytics,channel,raw){const seen=new Map(),ingest=analytics.tap?analytics.tap(channel,()=>{}):(a,d)=>analytics.ingestAudit(channel,a,d);return (action,data={})=>{let result;try{result=raw(action,data);}finally{
 try{let emit=true,key=null;
  if(channel==='ops'){
   if(action==='ticket-refund'&&data.refundStatus&&!['validated','failed'].includes(data.refundStatus))emit=false;
   if(action==='payout'&&['already','inflight'].includes(data.why))emit=false;
   const ticket=['ticket-signed','ticket-cancel','ticket-admit'].includes(action),completed=(action==='payout'||action==='ticket-refund')&&data.ok;
   if(ticket||completed||action==='ticket-refund'||(action==='payout'&&data.queued)){
    const identity=data.refundTx||data.txid||data.tx||data.uuid;
    if(identity||action==='payout'){key=createHash('sha256').update(JSON.stringify(ticket&&identity?[action,identity]:(action==='ticket-refund'||completed&&identity)?[action,identity||data.tx||null,!!data.ok]:[action,data.session||null,data.address||null,identity||null,!!data.ok,!!data.queued,data.drops||null])).digest('hex');if(seen.has(key))emit=false;}
   }
  }
  if(emit){if(key){seen.set(key,true);while(seen.size>10000)seen.delete(seen.keys().next().value);}ingest(action,data);}
 }catch{}
}return result;};}
