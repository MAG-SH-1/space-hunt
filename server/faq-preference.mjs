// Player guidance preference only; no gameplay or financial permissions.
export function createFaqPreferenceRoute({ profiles, sessionLive }) {
  return async function handle(req, res, u) {
    if (u.pathname !== '/api/player-faq') return false;
    const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'vary': 'x-hunt-address, x-hunt-sid', 'x-content-type-options': 'nosniff' }); res.end(JSON.stringify(body)); return true; };
    const address = String(req.headers['x-hunt-address'] || ''), sid = String(req.headers['x-hunt-sid'] || '');
    const live = () => !!sid && sid.length <= 128 && !sid.startsWith('ended-') && sessionLive(address, sid);
    if (!live()) return send(401, { error: 'auth-required' });
    if (req.method === 'GET') return send(200, { faqHidden: profiles.get(address)?.faqHidden === true });
    if (req.method !== 'POST') return send(405, { error: 'method' });
    let raw = ''; try { for await (const chunk of req) { raw += chunk; if (raw.length > 128) return send(413, { error: 'too-large' }); } } catch { return send(400, { error: 'bad-json' }); }
    let body; try { body = JSON.parse(raw); } catch { return send(400, { error: 'bad-json' }); }
    if (!body || Array.isArray(body) || Object.keys(body).length !== 1 || typeof body.faqHidden !== 'boolean') return send(400, { error: 'bad-preference' });
    if (!live()) return send(401, { error: 'auth-required' });
    const out = profiles.set(address, { faqHidden: body.faqHidden });
    if (!out.ok) return send(503, { error: out.error || 'profile-save-failed' });
    return send(200, { faqHidden: out.profile.faqHidden === true });
  };
}
