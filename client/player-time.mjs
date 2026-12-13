// t2806: player-facing times are shown in the player's own browser time zone (single owner of the zone choice).
// Zone = Intl.DateTimeFormat().resolvedOptions().timeZone; if it is missing or invalid -> UTC (label "UTC").
export function playerTimeZone() {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof z === 'string' && z) { new Intl.DateTimeFormat('en-GB', { timeZone: z }); return z; }
  } catch (_) {}
  return 'UTC';
}
// Short zone label for the moment d: the zone's short name in the page locale (e.g. "GMT+3", "MSK"), or the zone id if unavailable.
export function playerZoneLabel(d = new Date(), locale = 'en-GB') {
  const tz = playerTimeZone();
  if (tz === 'UTC') return 'UTC';
  try {
    const p = new Intl.DateTimeFormat(locale, { timeZone: tz, timeZoneName: 'short' }).formatToParts(d).find(x => x.type === 'timeZoneName');
    return p && p.value ? p.value : tz;
  } catch (_) { return tz; }
}
