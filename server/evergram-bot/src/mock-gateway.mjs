/**
 * In-memory Evergram gateway for tests. Never opens a real socket.
 * Delivery is ephemeral (RFC EVGM-0001 §14): if the recipient is
 * marked offline, the send is accepted but delivery fails so the
 * bot can retry (our queue keeps sent=false on delivery failure).
 */
export function createMockGateway({ registered = [], offline = new Set() } = {}) {
  const reg = new Set(registered);
  const chats = new Map(); // address -> chatId
  const messages = [];
  let chatSeq = 0;
  let connected = false;
  let ensureCalls = 0;
  let reconnectCalls = 0;
  const self = {
    kind: 'mock',
    url: 'mock://evergram',
    connect: async () => { connected = true; },
    disconnect: async () => { connected = false; },
    get connected() { return connected; },
    isRegistered: (address) => reg.has(address),
    register: (address) => { reg.add(address); },
    setOffline: (address, off = true) => {
      if (off) offline.add(address);
      else offline.delete(address);
    },
    ensureChat: async (address) => {
      ensureCalls += 1;
      if (!connected) throw new Error('not connected');
      if (!reg.has(address)) {
        const e = new Error('not-registered');
        e.code = 'IDENTITY_HAS_NO_DEVICES';
        throw e;
      }
      if (!chats.has(address)) {
        chatSeq += 1;
        chats.set(address, 'chat-' + chatSeq);
      }
      return chats.get(address);
    },
    reconnect: async () => { reconnectCalls += 1; connected = true; },
    sendMessage: async (chatId, text) => {
      if (!connected) throw new Error('not connected');
      const dest = [...chats.entries()].find(([, id]) => id === chatId)?.[0];
      if (!dest) throw new Error('unknown-chat');
      const delivered = !offline.has(dest);
      const rec = { chatId, to: dest, text, at: Date.now(), delivered };
      messages.push(rec);
      // Live gateway shape: a delivery failure is a NACK (accepted false),
      // not a silent accept, so the bot can retry (RFC mailbox).
      return {
        ok: delivered,
        accepted: delivered,
        delivered,
        acked: true,
        statusOk: delivered,
        statusCode: delivered ? 'OK' : 'offline',
        chatId,
      };
    },
    messages: () => messages.slice(),
    chats: () => new Map(chats),
    ensureChatCalls: () => ensureCalls,
    reconnectCalls: () => reconnectCalls,
  };
  return self;
}
