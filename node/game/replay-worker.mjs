// child process: replay a journal file with hunt-core and print the per-tick state-hash chain digest + samples
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { replay } from './hunt-core.mjs';
const require = createRequire(import.meta.url);
const [file] = process.argv.slice(2);
const job = JSON.parse(readFileSync(file, 'utf8'));
const cfg = { ...job.cfg, starmap: require('./live/3d/fixtures/starmap-active.json') };
const { hashes, result } = replay(cfg, job.journal);
const chain = createHash('sha256'); for (const h of hashes) chain.update(h);
process.stdout.write(JSON.stringify({ pid: process.pid, ticks: hashes.length, chain: chain.digest('hex'), hashes, result }));
