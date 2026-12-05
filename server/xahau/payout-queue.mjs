// Очередь выплат на диске: выгруженный баланс → Payment с пула. Переживает рестарт serve.
// Запись появляется ДО отправки, снимается (status:'done') только по tesSUCCESS в закрытом леджере.
// Ключ id = session|address — одна выплата на ворона за сессию, повтор не создаёт дубль.
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import {durableJson} from './durable-json.mjs';

export const FINAL = new Set(['done', 'unfunded', 'failed', 'cancelled']);
export function createPayoutQueue(file = null, {strict=false}={}) {
  const items = new Map();
  if (file && existsSync(file)) {
    try {
      const j = JSON.parse(readFileSync(file, 'utf8'));
      if(strict&&(!Array.isArray(j?.items)||j.items.some(it=>!it?.id||(it.kind==='refund'&&(!it.originalTx||!it.address||!/^\d+$/.test(String(it.drops))||BigInt(it.drops)<=0n||!Array.isArray(it.attempts)||it.attempts.some(a=>!a.hash||!Number.isFinite(a.firstLedger)||!Number.isFinite(a.lastLedger)||a.lastLedger<a.firstLedger))))))throw Error('Invalid queue shape');
      if(strict&&j.items.some(it=>it.submissionModel&&(it.submissionModel!=='prepared-hash-v1'||!['refund','payout'].includes(it.kind)||!Array.isArray(it.attempts)||!['unprepared','preparing','prepared'].includes(it.submissionState)||(it.submissionState==='prepared'&&!it.attempts.length))))throw Error('Invalid prepared-model provenance');
      for (const it of (j && j.items) || []) if (it && it.id) items.set(it.id, it);
    } catch(e) { if(strict)throw Error('Payout/refund journal corrupt: '+e.message); }
  }
  let lastGood=structuredClone([...items]),poisoned=false;
  function save() {
    if (!file) return;
    if(strict){try{if(poisoned)throw Error('Payout journal requires recovery');durableJson(file,{items:[...items.values()]});lastGood=structuredClone([...items]);}catch(e){poisoned=true;items.clear();for(const [k,v]of structuredClone(lastGood))items.set(k,v);throw e;}return;}
    try {
      mkdirSync(dirname(file), { recursive: true });
      const tmp = file + '.tmp';
      writeFileSync(tmp, JSON.stringify({ items: [...items.values()] }, null, 1));
      renameSync(tmp, file);
    } catch { /* журнал не должен ронять выплату */ }
  }
  const now = () => new Date().toISOString();
  return {
    file,get poisoned(){return poisoned;},
    reserveRefund({tx,payer,drops,round,reason}){const id='refund:'+tx,had=items.get(id);if(had){if(had.address!==payer||had.drops!==String(drops))throw Error('Refund identity mismatch');return had;}const it={id,kind:'refund',originalTx:tx,address:payer,drops:String(drops),balance:0,session:round,status:'pending',tries:0,created:now(),updated:now(),reason,attempts:[],submissionModel:'prepared-hash-v1',submissionState:'unprepared'};items.set(id,it);save();return it;},
    updateRefund(id,patch){const it=items.get(id);if(!it)throw Error('Missing payment intent');const next={...it,...patch,updated:now()};items.set(id,next);save();return next;},
    refundLiabilityDrops(){return [...items.values()].filter(it=>it.kind==='refund'&&it.status!=='done').reduce((n,it)=>n+BigInt(it.drops),0n);},
    get(id) { return items.get(id) || null; },
    // добавить (идемпотентно): уже есть — вернуть как есть
    add({ session, address, balance, drops, note = null, prepared = false }) {
      const id = session + '|' + address;
      const had = items.get(id);
      if (had) return had;
      const it = { id, session, address, balance, drops: String(drops), status: 'pending', tries: 0, created: now(), updated: now(), lastResult: null, txids: [], note, ...(prepared?{kind:'payout',attempts:[],submissionModel:'prepared-hash-v1',submissionState:'unprepared'}:{}) }; // Birth only: the existing-id return above must never migrate an unmarked journal item.
      items.set(id, it); save();
      return it;
    },
    attempt(id, res) {
      const it = items.get(id); if (!it) return null;
      it.tries++; it.updated = now();
      it.lastResult = (res && res.result) || (res && res.why) || null;
      if (res && res.txid && !it.txids.includes(res.txid)) it.txids.push(res.txid);
      if (res && res.ok) { it.status = 'done'; it.txid = res.txid; it.paidAt = now(); }
      else it.status = (res && res.unknown) ? 'unknown' : 'pending';   // unknown: перед повтором проверим леджер
      save();
      return it;
    },
    done(id, txid, why = 'ledger') {
      const it = items.get(id); if (!it) return null;
      it.status = 'done'; it.txid = txid || it.txid || null; it.paidAt = it.paidAt || now(); it.updated = now(); it.lastResult = it.lastResult || why;
      save(); return it;
    },
    // финал без оплаты: unfunded (tecUNFUNDED / пул пуст), failed (другой tec), cancelled (обнулено вручную) — без автоповтора
    close(id, status, why = null) {
      const it = items.get(id); if (!it) return null;
      it.status = status; it.updated = now(); if (why) it.lastResult = why; it.closedAt = now();
      save(); return it;
    },
    // урезать сумму до обеспеченной пулом (до отправки)
    resize(id, balance, drops, note = null) {
      const it = items.get(id); if (!it) return null;
      if (it.requested == null) it.requested = it.balance;
      it.balance = balance; it.drops = String(drops); it.updated = now(); if (note) it.note = note;
      save(); return it;
    },
    mark(id, status) { const it = items.get(id); if (it) { it.status = status; it.updated = now(); save(); } return it; },
    open() { return [...items.values()].filter(it => !FINAL.has(it.status)); },
    all() { return [...items.values()]; },
  };
}
