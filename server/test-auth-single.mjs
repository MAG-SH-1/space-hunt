// t1019u: один вход на кошелёк
import assert from 'node:assert';
import { createXamanAuth, mockSignInXumm } from './xahau/auth.mjs';
const A = 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh';
const auth = createXamanAuth({ xumm: mockSignInXumm({ account: A }), ravenOf: async () => true, minGapMs: 0 });
const pushed = []; auth.onNewSession(a => pushed.push(a));
assert.equal(auth.sessionOk(A, ''), true);
const st1 = await auth.start({ ip: '1' }); assert.equal((await auth.poll(st1.uuid)).status, 'unknown', 't1301u H3: uuid alone'); const s1 = await auth.poll(st1.uuid, st1.pollKey);
assert.ok(s1.sid && s1.takeOver);
const st2 = await auth.start({ ip: '2' }); const s2 = await auth.poll(st2.uuid, st2.pollKey);
assert.equal(auth.sessionOk(A, s1.sid), false, 'tablet revoked');
assert.equal(auth.sessionOk(A, ''), false, 'legacy revoked');
assert.equal(auth.sessionOk(A, s2.sid), true, 'pc ok');
assert.equal(auth.consumeTakeOver(A, s2.takeOver), true);
assert.deepEqual(pushed, [A, A]);
console.log('auth single-session OK');
