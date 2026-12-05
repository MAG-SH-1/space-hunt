// At-most-once retry safety: retain every prepared hash BEFORE broadcast; uncertain hashes block re-signing.
export const knownUnbroadcast=it=>it?.submissionModel==='prepared-hash-v1'&&!it.attempts?.length&&!it.txid&&!it.txids?.length&&['unprepared','preparing'].includes(it.submissionState)&&['pending','sending'].includes(it.status);
export function createRefundWorker({queue,send,check,build,onDone=()=>{},onStatus=()=>{},onPrepared=()=>{},onFailed=()=>{},kind='refund'}){const running=new Map();
 const publicState=it=>({refundStatus:it.status==='legacy-review'?'review-required':it.status==='done'?'validated':it.status==='failed'?'failed':it.status==='unknown'?'pending-validation':'queued',refundTx:it.txid||null,originalTx:it.originalTx,drops:it.drops,reason:it.reason,payer:it.address,session:it.session});
 function enqueue(rec,reason){return queue.reserveRefund({tx:rec.tx,payer:rec.payer,drops:rec.drops,round:rec.seatRound||rec.session,reason});}
 async function execute(id){if(queue.poisoned)throw Error('Payout journal requires recovery');let it=queue.get(id);if(!it||it.kind!==kind)throw Error('Unknown refund');if(it.status==='done'){onDone(it);return publicState(it);}if(it.status==='failed')return publicState(it);
  // Existing unmarked records are never adopted, even pending/tries0: legacy writes were not a durable never-broadcast barrier.
  if(!it.attempts?.length&&!knownUnbroadcast(it)){it=queue.updateRefund(id,{status:'legacy-review'});onStatus(publicState(it));return publicState(it);}
  for(const a of it.attempts||[]){if(a.terminal)continue;let r;try{r=await check(a,it);}catch{r={status:'unknown'};}
   // Legacy positive hints must include the matching prepared hash and a validated ledger inside its original issuance window, in addition to check() recipient/amount/tag verification.
   if(!it.submissionModel&&r.status==='validated'&&(!r.proof||String(r.proof.hash).toUpperCase()!==String(a.hash).toUpperCase()||!Number.isSafeInteger(a.firstLedger)||a.firstLedger<=0||!Number.isSafeInteger(a.lastLedger)||a.lastLedger<a.firstLedger||!Number.isSafeInteger(r.proof.ledger)||r.proof.ledger<a.firstLedger||r.proof.ledger>a.lastLedger))r={status:'unknown'};
   if(r.status==='validated'){it=queue.updateRefund(id,{status:'done',proof:r.proof||null,ledgerIndex:r.ledgerIndex||a.lastLedger,txid:a.hash,paidAt:new Date().toISOString()});onDone(it);onStatus(publicState(it));return publicState(it);}
   if(!['validated-failed','expired-absent-proven'].includes(r.status)){it=queue.updateRefund(id,{status:'unknown'});onStatus(publicState(it));return publicState(it);}
   const attempts=it.attempts.map(x=>x.hash===a.hash?{...x,terminal:r.status}:x);it=queue.updateRefund(id,{attempts,status:r.status==='validated-failed'?'failed':'pending'});if(r.status==='validated-failed'){it=queue.updateRefund(id,{proof:r.proof||null});onFailed(it);onStatus(publicState(it));return publicState(it);}
  }
  if(!it.submissionModel){it=queue.updateRefund(id,{status:'legacy-review'});onStatus(publicState(it));return publicState(it);}
  let prepared=false;try{it=queue.updateRefund(id,{status:'sending',tries:(it.tries||0)+1,submissionState:'preparing'});const result=await send(build(it),async a=>{if(!a?.hash||!Number.isFinite(a.lastLedger)||!Number.isFinite(a.firstLedger))throw Error('Missing signed transaction proof');it=queue.updateRefund(id,{attempts:[...(it.attempts||[]),a],status:'unknown',submissionState:'prepared'});prepared=true;await onPrepared(it,a);});
   if(!prepared)throw Error('Submit did not persist preparation');
   if(result?.validated&&result?.ok&&it.attempts.some(a=>a.hash===result.txid)){it=queue.updateRefund(id,{status:'done',proof:result.proof||null,ledgerIndex:result.ledgerIndex||it.attempts.find(a=>a.hash===result.txid)?.lastLedger,txid:result.txid,paidAt:new Date().toISOString()});onDone(it);}
   else{it=queue.updateRefund(id,{status:result?.validated?'failed':'unknown',proof:result?.proof||null,lastResult:result?.result||null});if(result?.validated)onFailed(it);}
  }catch(e){if(queue.poisoned)throw e;it=queue.updateRefund(id,{status:prepared?'unknown':'pending',submissionState:prepared?'prepared':'unprepared',lastResult:String(e.message).slice(0,160)});}
  onStatus(publicState(it));return publicState(it);
 }
 return{enqueue,state:tx=>{const it=queue.get('refund:'+tx);return it?publicState(it):null;},run(id){if(!running.has(id)){const p=execute(id).finally(()=>running.delete(id));running.set(id,p);}return running.get(id);}};
}
