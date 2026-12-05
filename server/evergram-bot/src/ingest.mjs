import { readdirSync, readFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ALERT_TYPES } from './constants.mjs';
import { formatAlert } from './alerts.mjs';

const TYPE_OK = new Set(Object.values(ALERT_TYPES));

/**
 * Read JSON events from the game spool and enqueue them (dedupe by id).
 * Processed files are moved to a sibling "done" directory. Never throws
 * past the caller for a single bad file.
 */
export function ingestSpool(bot, spoolDir, { doneDir } = {}) {
  if (!spoolDir) return { ingested: 0, skipped: 0 };
  const done = doneDir || join(spoolDir, 'done');
  let ingested = 0, skipped = 0;
  let names = [];
  try { names = readdirSync(spoolDir).filter((n) => n.endsWith('.json')); } catch { return { ingested: 0, skipped: 0 }; }
  mkdirSync(done, { recursive: true, mode: 0o770 });
  for (const name of names.sort()) {
    const src = join(spoolDir, name);
    try {
      const ev = JSON.parse(readFileSync(src, 'utf8'));
      if (!ev || !ev.id || !TYPE_OK.has(ev.type) || !ev.to) { skipped += 1; continue; }
      const r = bot.enqueueAlert({
        id: ev.id,
        type: ev.type,
        to: ev.to,
        params: ev.params || {},
        createdAt: ev.createdAt,
        text: ev.text,
      });
      if (r && (r.ok || r.duplicate)) {
        try { renameSync(src, join(done, name)); } catch {}
        if (!r.duplicate) ingested += 1;
        else skipped += 1;
      }
    } catch {
      skipped += 1;
    }
  }
  return { ingested, skipped };
}

/** Allow a preformatted text on the event to override formatAlert. */
export function textFor(ev) {
  if (ev && ev.text) return ev.text;
  return formatAlert(ev.type, ev.params || {});
}
