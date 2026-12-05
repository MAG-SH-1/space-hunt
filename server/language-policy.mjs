// Display-language eligibility is independent of hull/gameplay permissions.
export const LANGUAGE_WALLETS = Object.freeze(['rGCGLNVMAJyvVxJzh8tQiwScbXSpUbWfzN','rLexxQpbcPBoweabZvyXcYgYBgTJ4ukbto']);
const eligible=new Set(LANGUAGE_WALLETS);
export const canChooseLanguage=address=>typeof address==='string'&&eligible.has(address);
export const effectiveLanguage=(address,preference)=>canChooseLanguage(address)&&preference==='ru'?'ru':'en';
export function createLanguageRoutes({profiles,sessionLive}={}){
 return async function handle(req,res,u){
  if(u.pathname!=='/api/player-language')return false;
  const send=(status,body)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','vary':'x-hunt-address, x-hunt-sid','x-content-type-options':'nosniff'});res.end(JSON.stringify(body));return true;};
  const address=String(req.headers['x-hunt-address']||''),sid=String(req.headers['x-hunt-sid']||'');
  let live=false;try{live=!!sid&&sid.length<=128&&!sid.startsWith('ended-')&&!!sessionLive(address,sid);}catch{}
  if(!live)return send(401,{error:'auth-required'});
  if(req.method==='GET')return send(200,{language:effectiveLanguage(address,profiles.get(address)?.language),canChooseLanguage:canChooseLanguage(address)});
  if(req.method!=='POST')return send(405,{error:'method'});
  if(!canChooseLanguage(address))return send(403,{error:'language-forbidden',language:'en',canChooseLanguage:false});
  let raw='';try{for await(const chunk of req){raw+=chunk;if(raw.length>128)return send(413,{error:'too-large'});}}catch{return send(400,{error:'bad-json'});}
  let body;try{body=JSON.parse(raw);}catch{return send(400,{error:'bad-json'});}
  if(!body||Object.keys(body).some(k=>k!=='language')||!['en','ru'].includes(body.language))return send(400,{error:'bad-language'});
  // Recheck the native session after awaiting the body; account switches/revocation must not persist a preference.
  try{live=!!sessionLive(address,sid);}catch{live=false;}if(!live)return send(401,{error:'auth-required'});
  const out=profiles.set(address,{language:body.language});if(!out.ok)return send(503,{error:out.error||'profile-save-failed'});
  return send(200,{language:effectiveLanguage(address,out.profile.language),canChooseLanguage:true});
 };
}
