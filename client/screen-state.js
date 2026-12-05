// t1869: one base screen at a time. Hunt UI (HUD + touch) only when the server
// confirmed a paid seat, or the player explicitly chose spectate.
export const SCREENS = Object.freeze(['boot', 'login', 'lobby', 'paying', 'hunt', 'result', 'spectate']);
export const HUB_SCREENS = Object.freeze(['boot', 'login', 'lobby', 'paying', 'result']);
const MENU_OVERLAYS = new Set(['menu', 'ticket', 'login', 'death', 'result', 'keys', 'faq', 'profile', 'mint']);

export function inferScreen(ctx) {
  const c = ctx || {};
  if (c.loading) return 'boot';
  if (c.authOpen && !c.started) return 'login';
  if (c.summaryOpen) return 'result';
  if (c.ticketCover && !c.paidSeat) return 'paying';
  if (!c.started || c.ended) return 'lobby';
  // After a ship death the player may watch the rest of the session (sticks = spectate, not hunt combat).
  if (c.dead) return 'spectate';
  if (c.paidSeat) return 'hunt';
  const wantHunt = c.intent === 'hunter';
  if (wantHunt && !c.paidSeat) return c.ticketCover ? 'paying' : 'lobby';
  if (c.explicitSpectate || c.role === 'spectator') return 'spectate';
  return 'lobby';
}

export function touchAllowedFor(screen, overlay) {
  if (overlay && MENU_OVERLAYS.has(overlay)) return false;
  return screen === 'hunt' || screen === 'spectate';
}

export function applyScreenDom(body, screen, overlay) {
  if (!body) return screen;
  const st = SCREENS.includes(screen) ? screen : 'lobby';
  body.setAttribute('data-screen', st);
  if (overlay) body.setAttribute('data-overlay', overlay);
  else body.removeAttribute('data-overlay');
  body.classList.toggle('sh-hub', HUB_SCREENS.includes(st));
  return st;
}

export function inHuntClass(screen, overlay) {
  return touchAllowedFor(screen, overlay);
}
