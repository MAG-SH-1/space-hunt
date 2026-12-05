import assert from 'node:assert/strict';
import {
  ASSIST_CONE, ASSIST_BLEND, LOCK_CONE, BASE_SLACK, TOUCH_FIRE_MAX, TOUCH_LOCK_MAX, TURN_ASSIST,
  nudgeDir, pickConeTarget, leadDir, clampFireDir, maxFireAngle, firePlatFromDevice,
  noseFwd, angleBetween, lockStillValid,
} from './3d/aim-assist.mjs';
import { parseSigninUa } from './xahau/signin-ua.mjs';

const deg = d => d * Math.PI / 180;
const almost = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} !≈ ${b}`);
almost(ASSIST_CONE, deg(8));
almost(ASSIST_BLEND, 0.75);
almost(LOCK_CONE, deg(25));
almost(TURN_ASSIST, deg(15));
almost(BASE_SLACK, deg(20));
almost(TOUCH_LOCK_MAX, deg(50));
assert.equal(firePlatFromDevice('phone'), 'touch');
assert.equal(firePlatFromDevice('desktop'), 'mouse');
almost(maxFireAngle({ eligible: false }), BASE_SLACK);
almost(maxFireAngle({ eligible: true, locked: true }), TOUCH_LOCK_MAX);
const nose = { x: 1, y: 0, z: 0 };
const off4 = { x: Math.cos(deg(4)), y: Math.sin(deg(4)), z: 0 };
almost(angleBetween(nudgeDir(nose, off4), nose), deg(4) * 0.75, 1e-5);
const loose = clampFireDir({ dx: Math.cos(deg(10)), dy: Math.sin(deg(10)), dz: 0, yaw: 0, pitch: 0, maxAngle: BASE_SLACK });
assert.equal(loose.clamped, false);
const tight = clampFireDir({ dx: Math.cos(deg(40)), dy: Math.sin(deg(40)), dz: 0, yaw: 0, pitch: 0, maxAngle: BASE_SLACK });
assert.equal(tight.clamped, true);
almost(angleBetween(tight.dir, noseFwd(0, 0)), BASE_SLACK, 1e-5);
const back = clampFireDir({ dx: -1, dy: 0, dz: 0, yaw: 0, pitch: 0, maxAngle: BASE_SLACK });
assert.equal(back.clamped, true);
almost(angleBetween(back.dir, noseFwd(0, 0)), BASE_SLACK, 1e-5);
assert.equal(parseSigninUa('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36').device, 'phone');
const z = parseSigninUa('Mozilla/5.0 secret-token-abc Chrome/1.0');
assert.ok(!JSON.stringify(z).includes('secret') && !JSON.stringify(z).includes('Mozilla'));
console.log('PASS t1509 aim-assist + clamp + ua');
