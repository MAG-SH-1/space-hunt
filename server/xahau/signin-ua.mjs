// t1506u / t1509u: parse a stored User-Agent into a minimal platform record. Never returns the raw UA.

function cleanText(s, max = 40) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function parseSigninUa(ua) {
  const s = String(ua || '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 512);
  if (!s) return { device: 'unknown', os: 'unknown', browser: 'unknown', xaman: false };
  const xaman = /\bxaman\b|\bxumm\b|\bxapp\b/i.test(s);
  let device = 'desktop';
  if (/ipad|tablet|playbook|silk/i.test(s) || (/android/i.test(s) && !/mobile/i.test(s))) device = 'tablet';
  if (/(iphone|ipod|windows phone|\bmobile\b)/i.test(s) && !/ipad/i.test(s)) device = 'phone';
  let os = 'unknown';
  const android = s.match(/Android (\d+(?:\.\d+)?)/i);
  const ios = s.match(/OS (\d+)[._](\d+)/i);
  const mac = s.match(/Mac OS X (\d+)[._](\d+)/i);
  if (android) os = 'Android ' + android[1];
  else if (/windows nt 10/i.test(s) || /windows nt 11/i.test(s)) os = 'Windows 10+';
  else if (/windows nt/i.test(s)) os = 'Windows';
  else if (/iphone|ipod/i.test(s)) os = ios ? ('iOS ' + ios[1] + '.' + ios[2]) : 'iOS';
  else if (/ipad/i.test(s)) os = ios ? ('iPadOS ' + ios[1] + '.' + ios[2]) : 'iPadOS';
  else if (/mac os x/i.test(s)) os = mac ? ('macOS ' + mac[1] + '.' + mac[2]) : 'macOS';
  else if (/cros/i.test(s)) os = 'Chrome OS';
  else if (/android/i.test(s)) os = 'Android';
  else if (/linux/i.test(s)) os = 'Linux';
  const pick = re => { const m = s.match(re); return m ? m[1] : ''; };
  let browser = 'unknown';
  if (/edg(?:e|a|ios)?\/(\d+)/i.test(s)) browser = 'Edge ' + pick(/edg(?:e|a|ios)?\/(\d+)/i);
  else if (/opr\/(\d+)/i.test(s) || /opera\/(\d+)/i.test(s)) browser = 'Opera ' + (pick(/opr\/(\d+)/i) || pick(/opera\/(\d+)/i));
  else if (/fxios\/(\d+)/i.test(s) || /firefox\/(\d+)/i.test(s)) browser = 'Firefox ' + (pick(/fxios\/(\d+)/i) || pick(/firefox\/(\d+)/i));
  else if (/crios\/(\d+)/i.test(s)) browser = 'Chrome ' + pick(/crios\/(\d+)/i);
  else if (/samsungbrowser\/(\d+)/i.test(s)) browser = 'Samsung Internet ' + pick(/samsungbrowser\/(\d+)/i);
  else if (/; wv\)/i.test(s) && /chrome\/(\d+)/i.test(s)) browser = 'WebView ' + pick(/chrome\/(\d+)/i);
  else if (/chrome\/(\d+)/i.test(s) && !/chromium/i.test(s)) browser = 'Chrome ' + pick(/chrome\/(\d+)/i);
  else if (/version\/(\d+).*safari/i.test(s) || (/safari\//i.test(s) && !/chrome|chromium|crios/i.test(s))) {
    const v = pick(/version\/(\d+)/i);
    browser = v ? ('Safari ' + v) : 'Safari';
  }
  if (xaman && browser === 'unknown') browser = 'Xaman';
  return { device, os: cleanText(os, 40) || 'unknown', browser: cleanText(browser, 48) || 'unknown', xaman };
}

export function platRecord(p) {
  if (!p || typeof p !== 'object') return null;
  const device = (p.device === 'phone' || p.device === 'tablet' || p.device === 'desktop') ? p.device : 'unknown';
  return { device, os: cleanText(p.os, 40) || 'unknown', browser: cleanText(p.browser, 48) || 'unknown', xaman: !!p.xaman };
}
