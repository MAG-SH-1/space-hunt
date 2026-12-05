// One-writer durable known-funds projection. Unfunded invoices are NOT liabilities.
// Only validated balance deltas enter the book. Actual unclassified receipts are held individually.
import{durableJson,readJournal}from'./durable-json.mjs';
const integer=n=>Number.isSafeInteger(Number(n))&&Number(n)>0;
export function ledgerRecord(raw,pool){
 const r=raw?.result||raw,t=r.tx_json||r.tx||r,meta=r.meta||r.metaData;
 const hash=String(r.hash||t.hash||'').toUpperCase(),ledger=Number(r.ledger_index||t.ledger_index);
 if(r.validated!==true||!integer(ledger)||!/^[A-F0-9]{64}$/.test(hash)||!meta||!Array.isArray(meta.AffectedNodes))throw Error('Incomplete validated pool proof');
 let delta=0n;
 for(const n of meta.AffectedNodes){const a=n.ModifiedNode||n.CreatedNode||n.DeletedNode;if(a?.LedgerEntryType!=='AccountRoot')continue;const f=a.FinalFields||a.NewFields||{};if(f.Account!==pool)continue;
  if(n.CreatedNode)delta+=BigInt(f.Balance);else if(n.DeletedNode)delta-=BigInt(f.Balance);else if(a.PreviousFields?.Balance!=null)delta+=BigInt(f.Balance)-BigInt(a.PreviousFields.Balance);
 }
 return{hash,ledger,delta:String(delta),tx:t,meta};
}
export function createPoolAccounting({file=null,pool,rpc,now=Date.now,pageLimit=100,pageBudget=2,ledgerWindow=128,timeBudgetMs=250,recordBudget=8,cpuBudgetMs=40,log=()=>{}}={}){
 let s=readJournal(file)||{v:1,pool,anchor:null,events:{},holds:{},scan:null,status:'uninitialized',lastError:null};
 if(s.v!==1||s.pool!==pool||!s.events||Array.isArray(s.events)||!s.holds||Array.isArray(s.holds))throw Error('Pool accounting journal corrupt/mismatched');
 if(s.anchor&&(!integer(s.anchor.ledger)||!/^\d+$/.test(s.anchor.balance))||Object.values(s.events).some(e=>!integer(e.ledger)||!/^[-]?\d+$/.test(e.delta))||Object.values(s.holds).some(h=>!/^\d+$/.test(h.drops)))throw Error('Invalid financial projection shape');
 let poisoned=false,initializing=null,refreshing=null;
 function commit(fn){if(poisoned)throw Error('Accounting requires journal recovery');const c=structuredClone(s),out=fn(c);try{durableJson(file,c);}catch(e){poisoned=true;throw e;}s=c;return out;}
 function event(c,proof){if(!s.anchor||!integer(proof?.ledger)||!/^[A-F0-9]{64}$/.test(proof.hash)||!/^[-]?\d+$/.test(String(proof.delta)))throw Error('Unverified accounting event');if(proof.ledger<=c.anchor.ledger)return;const old=c.events[proof.hash];if(old&&(old.ledger!==proof.ledger||old.delta!==String(proof.delta)))throw Error('Ledger event mismatch');c.events[proof.hash]={ledger:proof.ledger,delta:String(proof.delta)};}
 function rawBalance(){if(!s.anchor)return null;return Object.values(s.events).reduce((n,e)=>n+BigInt(e.delta),BigInt(s.anchor.balance));}
 const held=(except=null)=>Object.entries(s.holds).reduce((n,[id,h])=>n+(id===except?0n:BigInt(h.drops)),0n);
 async function ensure(){if(s.anchor)return quote();if(!initializing)initializing=(async()=>{const r=await rpc('account_info',{account:pool,ledger_index:'validated'});if(r.validated!==true||!integer(r.ledger_index)||!/^\d+$/.test(r.account_data?.Balance))throw Error('Unvalidated opening balance');commit(c=>{c.anchor={ledger:Number(r.ledger_index),balance:r.account_data.Balance};c.tipSeen={...c.anchor};c.status='ready';});return quote();})().finally(()=>initializing=null);return initializing;}
 function quote(except=null){let b=rawBalance();if(b!==null&&s.tipSeen){let upper=BigInt(s.tipSeen.balance);for(const e of Object.values(s.events))if(e.ledger>s.tipSeen.ledger)upper+=BigInt(e.delta);if(upper<b)b=upper;}return{known:b!==null,drops:b===null?null:String(b-held(except)),rawDrops:b===null?null:String(b),heldDrops:String(held(except)),checkpointLedger:s.anchor?.ledger||null,ledger:s.anchor?Object.values(s.events).reduce((n,e)=>Math.max(n,e.ledger),s.anchor.ledger):null,status:s.status,gap:s.lastError,scan:structuredClone(s.scan)};}
 function stage(rec,proof){commit(c=>{event(c,proof);const id='incoming:'+rec.tx;if(!c.holds[id])c.holds[id]={drops:String(rec.drops),payer:rec.payer,round:rec.seatRound,state:'unclassified'};});}
 function accept(rec){commit(c=>{delete c.holds['incoming:'+rec.tx];});}
 function refund(rec){commit(c=>{c.holds['incoming:'+rec.tx]={drops:String(rec.drops),payer:rec.payer,round:rec.seatRound,state:'refund'};});}
 function reserve(id,drops){commit(c=>{c.holds[id]={drops:String(drops),state:'outgoing'};});}
 function complete(rec,proof,{holdId=null,feeId=null}={}){commit(c=>{event(c,proof);if(rec)delete c.holds['incoming:'+rec.tx];if(holdId)delete c.holds[holdId];if(feeId)delete c.holds[feeId];});}
 async function refresh(onRow=async()=>{}){if(refreshing)return refreshing;refreshing=(async()=>{await ensure();if(s.retryAt&&s.retryAt>now())return quote();const start=now();let pages=0,records=0;
  try{
   if(!s.scan){const tip=await rpc('account_info',{account:pool,ledger_index:'validated'});if(tip.validated!==true||!integer(tip.ledger_index))throw Error('Unvalidated accounting tip');const max=Math.min(Number(tip.ledger_index),s.anchor.ledger+ledgerWindow);if(max<=s.anchor.ledger)return quote();const snap=max===Number(tip.ledger_index)?tip:await rpc('account_info',{account:pool,ledger_index:max});if(snap.validated!==true||Number(snap.ledger_index)!==max||!/^\d+$/.test(snap.account_data?.Balance))throw Error('Pruned/unavailable snapshot');commit(c=>{c.tipSeen={ledger:Number(tip.ledger_index),balance:tip.account_data.Balance};c.scan={min:c.anchor.ledger+1,max,balance:snap.account_data.Balance,marker:null,pageDone:[],started:now()};c.status='catching-up';});}
   while(s.scan&&pages<pageBudget&&(pages===0||now()-start<timeBudgetMs)){const scan=structuredClone(s.scan);let r;
    try{r=await rpc('account_tx',{account:pool,binary:false,forward:true,ledger_index_min:scan.min,ledger_index_max:scan.max,limit:pageLimit,...(scan.marker==null?{}:{marker:scan.marker})});}catch(e){if(scan.marker!=null&&/marker/i.test(e.message)){commit(c=>{c.scan.marker=null;c.scan.pageDone=[];c.scan.started=now();c.scan.markerRestarts=(c.scan.markerRestarts||0)+1;if(c.scan.markerRestarts>3){c.status='history-unavailable';c.lastError='Repeated invalid marker: review RPC history';c.retryAt=now()+900000;}});break;}throw e;}
    if(r.validated!==true||!integer(r.ledger_index_min)||!integer(r.ledger_index_max)||Number(r.ledger_index_min)>scan.min||Number(r.ledger_index_max)<scan.max||!Array.isArray(r.transactions)||r.transactions.length>pageLimit)throw Error('Incomplete/pruned accounting page');
    const pageStart=now();let partial=false;for(const raw of r.transactions){const p=ledgerRecord(raw,pool);if(p.ledger<scan.min||p.ledger>scan.max)throw Error('Out-of-range accounting proof');if((s.scan.pageDone||[]).includes(p.hash))continue;if(records>=recordBudget||(records>0&&(now()-start>=timeBudgetMs||now()-pageStart>=cpuBudgetMs))){partial=true;break;}await onRow(raw,p);commit(c=>{event(c,p);(c.scan.pageDone||=[]).push(p.hash);});records++;}if(partial)break;
    pages++;const marker=r.marker??null;if(JSON.stringify(marker).length>4096)throw Error('Oversized opaque marker');
    commit(c=>{if(marker!=null){c.scan.marker=marker;c.scan.pageDone=[];c.status='catching-up';return;}let expected=BigInt(c.anchor.balance);for(const e of Object.values(c.events))if(e.ledger<=scan.max)expected+=BigInt(e.delta);if(expected!==BigInt(scan.balance))throw Error('Accounting delta/snapshot mismatch');c.anchor={ledger:scan.max,balance:scan.balance};for(const [h,e]of Object.entries(c.events))if(e.ledger<=scan.max)delete c.events[h];c.scan=null;c.status='ready';c.lastError=null;c.failures=0;c.retryAt=0;});
   }
  }catch(e){if(s.lastError!==String(e.message).slice(0,180))log('[cash reconciliation] history-unavailable: '+String(e.message).slice(0,180));commit(c=>{c.status='history-unavailable';c.lastError=String(e.message).slice(0,180);c.failures=(c.failures||0)+1;c.retryAt=now()+Math.min(900000,1000*2**Math.min(c.failures,10));});}
  return quote();})().finally(()=>refreshing=null);return refreshing;}
 return{file,ensure,refresh,quote,stage,async invoiceWindow(){await ensure();const t=await rpc('account_info',{account:pool,ledger_index:'validated'});if(t.validated!==true||!integer(t.ledger_index))throw Error('Invoice ledger unavailable');const maxLedger=Number(t.ledger_index)+60;if(maxLedger<32570||maxLedger>4294967295)throw Error('Absolute invoice ledger expiry unavailable');return{minLedger:Number(t.ledger_index)+1,maxLedger};},accept,refund,reserve,complete,hasHold:id=>!!s.holds[id],record:p=>commit(c=>event(c,p)),snapshot:()=>structuredClone(s)};
}
