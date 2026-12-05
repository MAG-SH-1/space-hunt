// t1028u: долговечный журнал (JSONL, переживает рестарты): входы Xaman и сессии охоты. Время — UTC (ts) + Europe/Kyiv (kyiv).
import { appendFile, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const kyivFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
export const kyiv = (t = Date.now()) => kyivFmt.format(new Date(t)) + ' Kyiv';
export function createAudit(file) {
  if (!file) return () => {};
  try { mkdirSync(dirname(file), { recursive: true }); } catch (_) {}
  return (action, data = {}) => {
    const t = Date.now();
    const row = { ts: new Date(t).toISOString(), kyiv: kyiv(t), action, ...data };
    appendFile(file, JSON.stringify(row) + '\n', () => {});
  };
}
