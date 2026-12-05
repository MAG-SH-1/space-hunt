import {catalog} from './catalog.mjs';
export function localeMessage(key,args={},locale='en'){const s=catalog[locale==='ru'?'ru':'en'][key]??catalog.en[key]??key;return s.replace(/\{(p\d+)\}/g,(all,k)=>Object.prototype.hasOwnProperty.call(args,k)?String(args[k]):all);}
