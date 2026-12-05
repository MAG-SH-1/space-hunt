// Test setup only: reserve a contiguous block of free TCP ports on 127.0.0.1 BELOW the Linux
// ephemeral range (this box: ip_local_port_range 32768–60999). Cluster tests used 47100–48600,
// so a client socket could take a node listen port (EADDRINUSE). Not part of any overlay package.
import net from 'node:net';

const LO = 24100;
const HI = 32767;

function listen(port) {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.once('error', rej);
    s.listen(port, '127.0.0.1', () => res(s));
  });
}

export async function reservePorts(n, { lo = LO, hi = HI } = {}) {
  if (n < 1) throw new Error('reservePorts: n >= 1');
  const span = hi - lo + 1 - n;
  if (span < 0) throw new Error('reservePorts: n too large for ' + lo + '-' + hi);
  const start = lo + Math.floor(Math.random() * (span + 1));
  for (let off = 0; off <= span; off++) {
    const base = lo + ((start - lo + off) % (span + 1));
    const held = [];
    try {
      for (let i = 0; i < n; i++) held.push(await listen(base + i));
      await Promise.all(held.map(s => new Promise(r => s.close(r))));
      return base;
    } catch {
      await Promise.all(held.map(s => new Promise(r => { try { s.close(() => r()); } catch { r(); } })));
    }
  }
  throw new Error('reservePorts: no free block of ' + n + ' ports in ' + lo + '-' + hi);
}
