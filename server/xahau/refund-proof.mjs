import{ledgerRecord}from'./pool-accounting.mjs';
// txnNotFound alone is NOT proof of non-payment. Retry only with complete validated history coverage.
export function covers(range,first,last){return String(range||'').split(',').some(r=>{const [a,b]=r.trim().split('-').map(Number);return Number.isFinite(a)&&a<=first&&(b??a)>=last;});}
export async function refundProof({attempt,it,lookup,coverage,pool,tag}){
 let raw=null,absent=false;try{raw=await lookup(attempt.hash);}catch(e){if(e.code==='txnNotFound')absent=true;else return{status:'unknown'};}
 const r=raw?.result||raw,t=r?.tx_json||r;
 if(r?.validated===true){let proof=null;try{const p=ledgerRecord(raw,pool);proof={hash:p.hash,ledger:p.ledger,delta:p.delta};}catch{}const code=r.meta?.TransactionResult;if(!code)return{status:'unknown'};if(code!=='tesSUCCESS')return{status:'validated-failed',proof};
 if(t.TransactionType==='Payment'&&t.Account===pool&&t.Destination===it.address&&t.Amount===it.drops&&Number(t.DestinationTag)===tag&&(!(r.hash||t.hash)||String(r.hash||t.hash).toUpperCase()===String(attempt.hash).toUpperCase())&&(Number(t.Flags||0)&0x20000)===0&&(r.meta.delivered_amount==null||r.meta.delivered_amount===it.drops))return{status:'validated',proof,ledgerIndex:Number(r.ledger_index||t.ledger_index)||null};return{status:'unknown'};}
 if(!absent)return{status:'unknown'};let c;try{c=await coverage();}catch{return{status:'unknown'};}
 if(c.validatedLedger>attempt.lastLedger&&covers(c.completeLedgers,attempt.firstLedger,attempt.lastLedger))return{status:'expired-absent-proven'};return{status:'unknown'};
}
