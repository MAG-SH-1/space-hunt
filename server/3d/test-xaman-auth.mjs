// node 3d/test-xaman-auth.mjs — вход через Xaman (SignIn) без сети: payload, опрос, hasRaven по карте.
import { createXamanAuth, mockSignInXumm, isAddr } from '../xahau/auth.mjs';
import { createXumm } from '../xahau/xumm.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('./cosmos.js');
const W = C.buildWorld(require('./fixtures/starmap-funding.json'));
const raven = W.ravens[0].address, eye = W.eye.address;
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fail++; };
const ravenOf = async a => C.isRaven(W, a);

ok(isAddr(raven) && !isAddr('guest:1') && !isAddr(''), 'isAddr: r-адрес да, гость/пусто нет');
{ const a = createXamanAuth({ xumm: null, ravenOf }); ok(!a.live && !(await a.start()).uuid, 'без Xumm: live=false — клиент идёт в меню как раньше'); }
{
  const a = createXamanAuth({ xumm: mockSignInXumm({ account: raven }), ravenOf, minGapMs: 0 });
  const s = await a.start();
  ok(s.live && /^auth-mock-/.test(s.uuid) && /xumm\.app\/sign\//.test(s.web) && s.qr && /^xumm:\/\//.test(s.deeplink), 'SignIn: uuid + web + qr + deeplink');
  ok((await a.poll(s.uuid)).status === 'unknown' && !(await a.poll(s.uuid, 'x'.repeat(String(s.pollKey).length))).address, 't1301u H3: uuid без pollKey (или с чужим) → unknown, без address/sid');
  const p = await a.poll(s.uuid, s.pollKey);
  ok(p.status === 'signed' && p.address === raven && p.hasRaven === true, 'подписал ворон → hasRaven=true');
  ok((await a.poll('чужой')).status === 'unknown', 'чужой uuid не опрашивается');
}
{
  const a = createXamanAuth({ xumm: mockSignInXumm({ account: eye }), ravenOf, minGapMs: 0 });
  const s = await a.start(); const p = await a.poll(s.uuid, s.pollKey);
  ok(p.status === 'signed' && p.address === eye && p.hasRaven === false, 'подписал не-ворон (Eye) → hasRaven=false');
}
{
  const a = createXamanAuth({ xumm: mockSignInXumm({ reject: true }), ravenOf, minGapMs: 0 });
  { const s = await a.start(); ok((await a.poll(s.uuid, s.pollKey)).status === 'rejected', 'отказ в Xaman → rejected'); }
  const w = createXamanAuth({ xumm: mockSignInXumm({}), ravenOf, minGapMs: 0 });
  { const s = await w.start(); ok((await w.poll(s.uuid, s.pollKey)).status === 'pending', 'ещё не подписан → pending'); }
  const g = createXamanAuth({ xumm: mockSignInXumm({}), ravenOf, minGapMs: 5000 });
  await g.start({ ip: '1.2.3.4' }); ok((await g.start({ ip: '1.2.3.4' })).error === 'slow-down', 'частые SignIn с одного IP — slow-down');
}
{
  // createXumm.createSignIn: txjson SignIn, без submit
  let body = null;
  const fetchImpl = async (url, init) => { body = JSON.parse(init.body); return { ok: true, text: async () => JSON.stringify({ uuid: 'u1', next: { always: 'https://xumm.app/sign/u1' }, refs: { qr_png: 'https://xumm.app/sign/u1_q.png' } }) }; };
  const x = createXumm({ key: 'k', secret: 's', fetchImpl });
  const r = await x.createSignIn({});
  ok(body.txjson.TransactionType === 'SignIn' && body.options.submit === false && /ворона/.test(body.custom_meta.instruction) && r.uuid === 'u1', 'Xumm payload: TransactionType SignIn, submit=false');
}
console.log(fail ? `\n${fail} FAIL` : '\nвсё OK');
process.exit(fail ? 1 : 0);
