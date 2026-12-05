import '../locales/runtime.js';
export function sectorFullCopy(state={}){const text={
 'invoice-unknown':globalThis.SpaceHuntI18n.t("m0776"),
 'not-paid':globalThis.SpaceHuntI18n.t("m0777"),
 inflight:globalThis.SpaceHuntI18n.t("m0778"),
 queued:globalThis.SpaceHuntI18n.t("m0779"),
 'pending-validation':globalThis.SpaceHuntI18n.t("m0780"),
 validated:globalThis.SpaceHuntI18n.t("m0781"),
 failed:globalThis.SpaceHuntI18n.t("m0782"),
 'review-required':globalThis.SpaceHuntI18n.t("m0783"),
 recovery:globalThis.SpaceHuntI18n.t("m0784")};return text[state.refundStatus]||globalThis.SpaceHuntI18n.t("m0785");}
function refundTone(status){if(status==='validated')return 'ok';if(status==='failed'||status==='review-required'||status==='invoice-unknown')return 'err';if(!status)return 'err';return 'warn';}
function refundXah(state){const xah=Number(state&&state.xah),drops=Number(state&&state.drops);if(Number.isFinite(xah)&&xah>0)return xah;if(Number.isFinite(drops)&&drops>0)return drops>=1000?drops/1e6:drops;return null;}
export function createSectorFullUI({document=globalThis.document,getAuth=()=>null,onMenu=()=>{},onNext=()=>{},onOpen=()=>{}}={}){const $=id=>document.getElementById(id),box=$('sectorFullBox');let state=null,key=null;const authKey=()=>{const a=getAuth();return a?.address+'|'+(a?.sid||'');};
 function hide(){box.style.display='none';}function reset(){hide();state=null;key=null;if(box)delete box.dataset.refundTone;$('sectorFullStatus').textContent='';$('sectorFullCount').textContent='';}
 function syncAuth(){if(key!==null&&key!==authKey())reset();}
 function render(){if(!state)return;const title=$('sectorFullTitleText'),reason=state.reason||state.why;if(title)title.textContent=reason==='invoice-unknown'?globalThis.SpaceHuntI18n.t("m0786"):reason&&reason!=='sector-full'?globalThis.SpaceHuntI18n.t("m0787"):globalThis.SpaceHuntI18n.t("m0722");box.dataset.refundTone=refundTone(state.refundStatus);$('sectorFullStatus').textContent=sectorFullCopy(state);{const amt=refundXah(state);if(amt!=null){const b=document.createElement('b');b.className='refundAmt';b.textContent=(Math.abs(amt-Math.round(amt))<1e-9?String(Math.round(amt)):String(amt))+' XAH';$('sectorFullStatus').appendChild(document.createTextNode(' '));$('sectorFullStatus').appendChild(b);}}$('sectorFullCount').textContent=Number.isInteger(state.paidSeats)&&Number.isInteger(state.seatLimit)?globalThis.SpaceHuntI18n.t("m0788",{p0:(state.paidSeats),p1:(state.seatLimit)}):globalThis.SpaceHuntI18n.t("m0789");const next=$('sectorFullNext');next.hidden=state.kind==='next'||state.refundStatus==='recovery';next.disabled=!state.nextAvailable;}
 function open(s){syncAuth();key=authKey();state={...s};onOpen();render();box.style.display='flex';}
 $('sectorFullMenu').onclick=()=>{hide();onMenu();};$('sectorFullNext').onclick=()=>{syncAuth();if(!state||!state.nextAvailable||$('sectorFullNext').disabled)return;hide();onNext();};
 return{open,hide,reset,syncAuth,update(cap){syncAuth();if(!state)return;const c=state.kind==='next'?cap.next:cap.current;state={...state,...c,nextAvailable:!!cap.next&&!cap.next.full&&!cap.next.own&&!cap.next.recovery};render();},get visible(){return box.style.display==='flex';}};
}
