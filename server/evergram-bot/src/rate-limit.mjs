import {
  SEND_MAX, SEND_WINDOW_MS,
  CREATE_CHAT_MAX, CREATE_CHAT_WINDOW_MS,
} from './constants.mjs';

function prune(times, now, windowMs) {
  return times.filter((t) => now - t < windowMs);
}

export function createLimiter() {
  return { sends: [], creates: [] };
}

export function canSend(lim, now = Date.now()) {
  lim.sends = prune(lim.sends, now, SEND_WINDOW_MS);
  return lim.sends.length < SEND_MAX;
}

export function recordSend(lim, now = Date.now()) {
  lim.sends = prune(lim.sends, now, SEND_WINDOW_MS);
  lim.sends.push(now);
}

export function canCreateChat(lim, now = Date.now()) {
  lim.creates = prune(lim.creates, now, CREATE_CHAT_WINDOW_MS);
  return lim.creates.length < CREATE_CHAT_MAX;
}

export function recordCreateChat(lim, now = Date.now()) {
  lim.creates = prune(lim.creates, now, CREATE_CHAT_WINDOW_MS);
  lim.creates.push(now);
}

export function msUntilSend(lim, now = Date.now()) {
  lim.sends = prune(lim.sends, now, SEND_WINDOW_MS);
  if (lim.sends.length < SEND_MAX) return 0;
  return Math.max(0, SEND_WINDOW_MS - (now - lim.sends[0]));
}

export function msUntilCreateChat(lim, now = Date.now()) {
  lim.creates = prune(lim.creates, now, CREATE_CHAT_WINDOW_MS);
  if (lim.creates.length < CREATE_CHAT_MAX) return 0;
  return Math.max(0, CREATE_CHAT_WINDOW_MS - (now - lim.creates[0]));
}
