import {localeMessage} from '../locales/server.mjs';
// Xaman SignRequest (REST). Ключи передаёт вызывающий; этот модуль их не хранит и не логирует.
export function presentPayload(j) {
  const uuid = j && j.uuid;
  if (!uuid) throw new Error('Xumm: нет uuid');
  const web = (j.next && j.next.always) || `https://xumm.app/sign/${uuid}`;
  const qr = (j.refs && j.refs.qr_png) || `https://xumm.app/sign/${uuid}_q.png`;
  const deeplink = `xumm://xumm.app/sign/${uuid}`;
  const ws = j.refs && j.refs.websocket_status;
  return { uuid, web, qr, deeplink, ws };
}

export function createXumm({ key, secret, fetchImpl = globalThis.fetch, base = 'https://xumm.app/api/v1/platform' }) {
  if (!key || !secret) throw new Error('XUMM_API_KEY and XUMM_API_SECRET are required');
  async function call(method, path, body) {
    const res = await fetchImpl(base + path, {
      method,signal:AbortSignal.timeout(8000),
      headers: {
        'X-API-Key': key,
        'X-API-Secret': secret,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 180) }; }
    if (!res.ok) {
      const msg = (json && (json.error && (json.error.reference || json.error.message) || json.message)) || ('HTTP ' + res.status);
      throw new Error('Xumm ' + msg);
    }
    return json;
  }
  return {
    async createPayload(txjson, { instruction, expire = 120, userToken = null, identifier = null, forceNetwork = null } = {}) {
      const body = {
        txjson,
        options: { submit: true, expire, ...(forceNetwork ? { force_network: String(forceNetwork).toUpperCase() } : {}) },   // t1790: force_network pins Xaman to Xahau
        custom_meta: { instruction: instruction || localeMessage('xaman.ticket.default'),...(identifier?{identifier}:{}) },
      };
      // user_token с прошлого SignIn → пуш в Xaman на уже вошедший аккаунт (без повторного QR)
      if (userToken) body.user_token = userToken;
      const json = await call('POST', '/payload', body);
      return { ...presentPayload(json), pushed: !!json.pushed, raw: json };
    },
    // Xaman SignIn: подпись без транзакции — только подтверждение аккаунта (response.account). Ничего не отправляется в леджер.
    async createSignIn({ instruction, expire = 5 } = {}) {
      const json = await call('POST', '/payload', {
        txjson: { TransactionType: 'SignIn' },
        options: { submit: false, expire },
        custom_meta: { instruction: instruction || localeMessage('xaman.signin') },
      });
      return { ...presentPayload(json), raw: json };
    },
    async getPayloadByCustomIdentifier(identifier){return call('GET','/payload/ci/'+encodeURIComponent(identifier));},
    async getPayload(uuid) {
      return call('GET', '/payload/' + encodeURIComponent(uuid));
    },
    // t975u: снять старый SignRequest, чтобы игрок не подписал прошлую сессию после рестарта
    async deletePayload(uuid) {
      return call('DELETE', '/payload/' + encodeURIComponent(uuid));
    },
  };
}
