(function(){'use strict';
var I=globalThis.SpaceHuntI18n,t=function(k){return I?I.t(k):k};
// static star field: drawn once per resize, no animation (light device load)
var c=document.getElementById('stars'),g=c.getContext&&c.getContext('2d');
function stars(){if(!g)return;var d=Math.min(2,window.devicePixelRatio||1),w=innerWidth,h=innerHeight;c.width=w*d;c.height=h*d;g.setTransform(d,0,0,d,0,0);g.fillStyle='#03080f';g.fillRect(0,0,w,h);var s=1193,n=Math.round(w*h/2600);for(var i=0;i<n;i++){s=(s*16807)%2147483647;var x=s%w;s=(s*16807)%2147483647;var y=s%h;s=(s*16807)%2147483647;var r=(s%100)/100;g.globalAlpha=.35+r*.65;g.fillStyle=r>.93?'#9fe8ff':'#ffffff';g.fillRect(x,y,r>.85?2:1,r>.85?2:1);}g.globalAlpha=1;}
stars();addEventListener('resize',stars);
var btn=document.getElementById('check'),st=document.getElementById('status'),busy=false;
function check(manual){if(busy)return;busy=true;if(manual){btn.disabled=true;st.textContent=t('maintenance.checking');}
 var ac=window.AbortController?new AbortController():null,timer=setTimeout(function(){if(ac)ac.abort();},8000);
 fetch('/api/maintenance',{cache:'no-store',signal:ac&&ac.signal}).then(function(r){if(!r.ok)throw Error('http '+r.status);return r.json();}).then(function(j){
  if(j&&typeof j.mode==='string'&&j.mode!=='maintenance'&&j.gameOpen===true){st.textContent=t('maintenance.open');setTimeout(function(){location.replace('/');},900);return;}
  if(manual||st.textContent)st.textContent=t('maintenance.still');
 }).catch(function(){st.textContent=t('maintenance.unreachable');}).then(function(){clearTimeout(timer);busy=false;btn.disabled=false;});}
btn.addEventListener('click',function(){check(true);});
setInterval(function(){if(!document.hidden)check(false);},60000);   // quiet retry; no countdown or ETA
var faq=document.getElementById('faq'),tog=document.getElementById('faqToggle');
function showFaq(on){faq.hidden=!on;tog.setAttribute('aria-expanded',on?'true':'false');if(on)document.getElementById('faqTitle').focus&&faq.scrollIntoView({behavior:'smooth',block:'start'});else tog.focus();}
tog.addEventListener('click',function(){showFaq(faq.hidden);});document.getElementById('faqClose').addEventListener('click',function(){showFaq(false);});
if(location.hash==='#faq')showFaq(true);
})();
