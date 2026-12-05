// Runtime-only retry of the SAME already-prepared blob. No signing, storage or credentials here.
export async function broadcastPrepared(client,signed){
 const request=()=>client.request({command:'submit',tx_blob:signed.tx_blob,fail_hard:true});
 try{return{response:await request()};}catch{
  try{const t=await client.request({command:'tx',transaction:signed.hash});if(t?.result?.validated)return{known:t.result};}catch{}
  try{return{response:await request(),replayedSameBlob:true};}catch{return{uncertain:true};}
 }
}
