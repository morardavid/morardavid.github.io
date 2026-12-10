/**
 * "Let me send you an email": a Google Apps Script web app behind morardavid.github.io.
 *
 * A visitor leaves their email and what brings them there. This script:
 *   receive -> check the request -> log it in the Sheet -> write a short introduction for that topic
 *   -> email the introduction with David's CV attached -> answer the page.
 *
 * The email goes out instantly, inside the web request. If sending fails, the row is
 * marked "queued" and a 5-minute worker (sendQueued) retries it.
 *
 * No secrets live here: the script runs as David's Google account, so it needs no keys.
 */

const CONFIG = {
  sheetName: 'Leads',
  senderName: 'David Morard',
  replyTo: 'hello.morardavid@proton.me',
  siteUrl: 'https://morardavid.github.io',
  linkedinUrl: 'https://www.linkedin.com/in/morardavid',
  perAddressPerDay: 1,    // max emails to the same address in 24 hours
  dailyCap: 40,           // max emails per day in total (Gmail allows 100 recipients a day)
};

const CV_URL = CONFIG.siteUrl + '/cv/david-morard-cv-light.pdf';
const CV_FILENAME = 'David-Morard-CV.pdf';

const REPO_URL = 'https://github.com/morardavid/morardavid.github.io/tree/main/automation';

// One paragraph per answer to "What brings you here?" on the site. Unknown values fall back to 'curious'.
// `at` is " at Acme" when the visitor used a work address, otherwise empty.
const FOCUS = {
  'gtm-role': {
    name: 'a GTM engineering role',
    paragraph: (at) => 'You are looking at a GTM engineering role' + at + ', so here is what I would bring. I connect CRM, calendar and inbox so a lead gets an answer and a booked slot without anyone copying data by hand, with Google Apps Script, APIs and webhooks. Having carried a quota myself, I build for the way reps actually work, not for the diagram.',
  },
  'ai-ops-role': {
    name: 'an AI sales ops role',
    paragraph: (at) => 'You are looking at an AI sales ops role' + at + ', so here is what I would bring. I build voice and chat agents that answer inbound leads in several languages, test each version against the last, and keep tuning them from real conversations until they hold up. Around them, I automate the steps between lead, call and booked demo.',
  },
  'project': {
    name: 'a project',
    paragraph: (at) => 'You have a project in mind' + at + ', so here is how I work on one. A short call to map the process and the one number it should move. A first working version, quickly, with the tools your team already uses. Then I measure, improve, and hand it over documented so your team can run it.',
  },
  'curious': {
    name: 'my work',
    paragraph: () => 'You are curious about my work, so here is a short tour. On my site you will find the AI agents, automations and training tools I build, and the road that led here.',
  },
};

const INTRO = 'I have changed trades more than once. I built robots in Switzerland, spent years between languages and countries, then learned to sell, from SDR to account executive, with 177% of quota in my best quarter. Today I build the systems sales teams run on.';
const LESSON = 'One lesson stays with me: callers hung up when an AI introduced itself first, and stayed when it gave the reason for the call first. People come before technology.';

// Free mail providers: no company name for these.
const FREE_MAIL = ['gmail', 'googlemail', 'yahoo', 'ymail', 'hotmail', 'outlook', 'live', 'msn', 'icloud', 'me', 'mac',
  'proton', 'protonmail', 'pm', 'gmx', 'aol', 'mail', 'yandex', 'zoho', 'hey', 'fastmail', 'web', 't-online', 'orange',
  'free', 'laposte', 'libero', 'bluewin', 'ik', 'etik', 'tutanota', 'tuta', 'qq', '163', 'telefonica', 'movistar', 'sapo'];

// "anna@acme-labs.co.uk" -> "Acme-labs". Returns '' for free mail providers.
function companyFrom(email) {
  const parts = email.split('@')[1].split('.');
  if (parts.length < 2) return '';
  const twoPart = parts.length >= 3 && ['co', 'com', 'org', 'net', 'ac', 'gov'].includes(parts[parts.length - 2]);
  const label = parts[parts.length - (twoPart ? 3 : 2)];
  if (!label || FREE_MAIL.includes(label)) return '';
  return /\d/.test(label) || label.length <= 3 ? label : label.charAt(0).toUpperCase() + label.slice(1);
}

/* ---------------- 1. The web request ---------------- */

function doPost(e) {
  const steps = ['Form received'];
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const email = String(body.email || '').trim().toLowerCase();
    const focus = FOCUS[body.focus] ? body.focus : 'curious';
    let row = 0;

    if (!isEmail(email)) return reply({ ok: false, error: 'invalid_email' });

    const lock = LockService.getScriptLock();
    lock.waitLock(10000); // two visitors at once can't both slip past the limit
    try {
      const sheet = getSheet();
      const limit = rateLimit(sheet, email);
      if (limit) return reply({ ok: false, error: limit });
      steps.push('Checked the request');
      sheet.appendRow([new Date(), email, focus, clean(body.notes, 500), clean(body.source, 50), 'sending', '']);
      row = sheet.getLastRow();
      steps.push('Logged the request');
    } finally {
      lock.releaseLock();
    }
    steps.push('Wrote the introduction');

    // Send straight away. If Gmail or the CV fetch fails, the row goes back to "queued"
    // and the 5-minute worker retries it.
    try {
      sendOne(email, focus);
      getSheet().getRange(row, 6, 1, 2).setValues([['sent', new Date()]]);
      steps.push('Sent the CV and introduction');
    } catch (err) {
      console.error(err);
      getSheet().getRange(row, 6, 1, 2).setValues([['queued', 'retry: ' + String(err).slice(0, 150)]]);
      steps.push('CV and introduction queued');
    }

    return reply({ ok: true, steps: steps, topic: FOCUS[focus].name, letter: letterText(focus, email), cv: CV_URL });
  } catch (err) {
    console.error(err);
    return reply({ ok: false, error: 'server_error' });
  }
}

// Visiting the URL in a browser shows this, handy to check the deployment is alive.
function doGet() {
  return reply({ ok: true, service: 'website-summary' });
}

/* ---------------- 2. The email worker ---------------- */

// Sends one email: the introduction with the CV attached.
function sendOne(email, focus) {
  const cv = UrlFetchApp.fetch(CV_URL).getBlob().setName(CV_FILENAME);
  MailApp.sendEmail({
    to: email,
    subject: 'David Morard: CV and a short introduction',
    body: letterText(focus, email),
    htmlBody: letterHtml(focus, email),
    name: CONFIG.senderName,
    replyTo: CONFIG.replyTo,
    attachments: [cv],
    inlineImages: { mark: markBlob() },
  });
}

// Retry worker (time trigger, every 5 minutes): re-sends anything left "queued" after a failure.
function sendQueued() {
  const sheet = getSheet();
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {            // row 0 is the header
    const [, email, focus, , , status] = rows[i];
    if (status !== 'queued') continue;
    try {
      sendOne(email, focus);
      sheet.getRange(i + 1, 6, 1, 2).setValues([['sent', new Date()]]);
    } catch (err) {
      console.error(err);
      sheet.getRange(i + 1, 6, 1, 2).setValues([['failed', String(err).slice(0, 200)]]);
    }
  }
}

/* ---------------- 3. The introduction ---------------- */

function letterParagraphs(focus, email) {
  const topic = FOCUS[focus] || FOCUS.curious;
  const company = companyFrom(email);
  return [
    'Thank you for your interest. You will find my CV attached, and a few lines about where I come from.',
    INTRO + ' ' + LESSON,
    topic.paragraph(company ? ' at ' + company : ''),
    'If what you are building could use this, I would be glad to talk about it. Just reply to this email.',
  ];
}

function letterText(focus, email) {
  return ['Hello,', '', ...letterParagraphs(focus, email).flatMap((p) => [p, '']),
    'Best,', 'David', '', '--', 'David Morard', 'GTM and AI sales operations',
    CONFIG.siteUrl, CONFIG.linkedinUrl, '',
    'My CV: ' + CV_URL,
    'Sent by my own automation, built with Google Apps Script. The code: ' + REPO_URL].join('\n');
}

/* Brand: espresso on egg white, Hanken Grotesk (falls back to Helvetica), hairlines,
   one Swiss red cell in the mark and nowhere else. Tables, because email clients need them. */
const C = { bg: '#FBFAF6', ink: '#2E2017', muted: '#62544A', line: '#E6E2DA', cell: '#D9D4CB', red: '#C8102E' };
const FONT = "'Hanken Grotesk',Helvetica,Arial,sans-serif";
const z = 'font-size:0;line-height:0';

// The mark: a 4x4 grid of quiet cells, one red cell top right.
// The brand mark (dot matrix with the red square), embedded in the email itself
// as an inline image, so it shows without loading anything from the web.
const MARK_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAWfmNhQlgAABZ+anVtYgAAAB5qdW1kYzJwYQARABCAAACqADibcQNjMnBhAAAAFlhqdW1iAAAAR2p1bWRjMm1hABEAEIAAAKoAOJtxA3VybjpjMnBhOjMwM2RkNDQxLWE5YTktNDA2Yi04NzkzLWYwMDkzZDQwMzEwNAAAAAOTanVtYgAAAClqdW1kYzJhcwARABCAAACqADibcQNjMnBhLmFzc2VydGlvbnMAAAAAuGp1bWIAAABEanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5pbmdyZWRpZW50LnYzAAAAABhjMnNocNCS0zLKkGv6FE6JnZ0KPAAAAGxjYm9yo2lkYzpmb3JtYXRpaW1hZ2UvcG5namluc3RhbmNlSUR4LHhtcDppaWQ6ZTIwNzFkNjgtY2UwZS00ZTMxLTk3OTktYThiNTMwMWNkNGZkbHJlbGF0aW9uc2hpcGhwYXJlbnRPZgAAAeJqdW1iAAAAQWp1bWRjYm9yABEAEIAAAKoAOJtxE2MycGEuYWN0aW9ucy52MgAAAAAYYzJzaK61r6uJBZ7DDKuCcL73JIQAAAGZY2JvcqJnYWN0aW9uc4KiZmFjdGlvbmtjMnBhLm9wZW5lZGpwYXJhbWV0ZXJzoWtpbmdyZWRpZW50c4GiY3VybHgtc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5pbmdyZWRpZW50LnYzZGhhc2hYIAJUgJuQ3la+Lp/00feHJ0K2HzHwss18SMo7B4ilK2XipGZhY3Rpb254HWNvbS5hbnRocm9waWMuY2xhdWRlLnByb3ZpZGVkanBhcmFtZXRlcnOheB9jb20uYW50aHJvcGljLm9yaWdpbi1jb25maWRlbmNlZ3Vua25vd25rZGVzY3JpcHRpb254ZkNsYXVkZSBwcm92aWRlZCB0aGlzIGZpbGUgYXQgdGhlIHJlcXVlc3Qgb2YgYSB1c2VyIGFuZCBtYXkgaGF2ZSBjcmVhdGVkIG9yIG1vZGlmaWVkIHRoZSBmaWxlIGNvbnRlbnRzLm1zb2Z0d2FyZUFnZW50oWRuYW1lZkNsYXVkZXJhbGxBY3Rpb25zSW5jbHVkZWT1AAAAyGp1bWIAAABAanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5oYXNoLmRhdGEAAAAAGGMyc2hpw6UkyKjO/wThTKwLyBeHAAAAgGNib3KlY2FsZ2ZzaGEyNTZjcGFkTQAAAAAAAAAAAAAAAABkaGFzaFggG8UDcjRrWNCg29cSIE7BuJSupOz9jW7l443xIGGxLPVkbmFtZW5qdW1iZiBtYW5pZmVzdGpleGNsdXNpb25zgaJlc3RhcnQYIWZsZW5ndGgZFooAAAI+anVtYgAAACdqdW1kYzJjbAARABCAAACqADibcQNjMnBhLmNsYWltLnYyAAAAAg9jYm9ypWNhbGdmc2hhMjU2aXNpZ25hdHVyZXhNc2VsZiNqdW1iZj0vYzJwYS91cm46YzJwYTozMDNkZDQ0MS1hOWE5LTQwNmItODc5My1mMDA5M2Q0MDMxMDQvYzJwYS5zaWduYXR1cmVqaW5zdGFuY2VJRHgseG1wOmlpZDpkYzE0ODc0MC00NWNkLTQ3OWUtOGE4Zi1iODE3NWFlOTgxNTRyY3JlYXRlZF9hc3NlcnRpb25zg6JjdXJseC1zZWxmI2p1bWJmPWMycGEuYXNzZXJ0aW9ucy9jMnBhLmluZ3JlZGllbnQudjNkaGFzaFggAlSAm5DeVr4un/TR94cnQrYfMfCyzXxIyjsHiKUrZeKiY3VybHgqc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5hY3Rpb25zLnYyZGhhc2hYIBiBuPUjRp05mbIt4NJQx12WpnBpGHOlWsTiH0NnrqOAomN1cmx4KXNlbGYjanVtYmY9YzJwYS5hc3NlcnRpb25zL2MycGEuaGFzaC5kYXRhZGhhc2hYIPFuACQCt96QKWYoRdqXhtR/VGboSwHY/R9+oSLwzxtBdGNsYWltX2dlbmVyYXRvcl9pbmZvo2RuYW1lb0FudGhyb3BpYyBGaWxlc2d2ZXJzaW9uZTEuMC4wa3NwZWNWZXJzaW9uZTIuNC4wAAAQOGp1bWIAAAAoanVtZGMyY3MAEQAQgAAAqgA4m3EDYzJwYS5zaWduYXR1cmUAAAAQCGNib3LShFkCEqIBJhghWQIKMIICBjCCAY2gAwIBAgIUQOWgCu7COdC+uIP6BkIFPWdVEwAwCgYIKoZIzj0EAwMwSTEXMBUGA1UEChMOQW50aHJvcGljLCBQQkMxLjAsBgNVBAMTJUFudGhyb3BpYyBDb250ZW50IENyZWRlbnRpYWxzIFJvb3QgQ0EwHhcNMjYwODA3MTg0MzU2WhcNMjgwODA2MTk0MzU2WjBEMRcwFQYDVQQKEw5BbnRocm9waWMsIFBCQzEpMCcGA1UEAxMgQW50aHJvcGljIENsYXVkZSBDb250ZW50IFNpZ25pbmcwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAASYegpry1AYBRTVNL1CpTlbROnY3dey+UrsF9C3phYrATN3ZHf93Mo8RQN0KOUuOn19P4oWNFWe5n2/She9N7eTo1gwVjAOBgNVHQ8BAf8EBAMCB4AwFQYDVR0lBA4wDAYKKwYBBAGD6F4CATAMBgNVHRMBAf8EAjAAMB8GA1UdIwQYMBaAFM5R4gSBTmRbI/jjxM+aPpzB11zCMAoGCCqGSM49BAMDA2cAMGQCMDFzHRSeAXrSy1WOzkbhPZ6Km2wGTmZ/2gK18k8BQGXyqz88Rdrz6CTX9flAnYNVxgIwcF9c3fVhqmJKpi+UhasNUMko69cyX6STPfta3Q8EjyzDjzoyrol46FP6VFHhvUcJoWNwYWRZDZ4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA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';

function markBlob() {
  return Utilities.newBlob(Utilities.base64Decode(MARK_PNG_BASE64), 'image/png', 'morardavid-mark.png');
}

function markHtml(size) {
  return '<img src="cid:mark" width="' + size + '" height="' + size + '" alt="" style="display:block;width:' + size + 'px;height:' + size + 'px;border:0">';
}

// Same as the Proton signature: name with the mark as a full stop, role, links.
function footerHtml() {
  const t = 'font-family:' + FONT + ';';
  return '<tr><td style="padding:16px 0 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' +
      '<td valign="top" style="padding:0 8px 0 0;' + t + 'font-size:15px;line-height:16px;color:' + C.ink + '">David Morard</td>' +
      '<td valign="top" style="padding:1px 0 0">' + markHtml(16) + '</td>' +
    '</tr></table></td></tr>' +
    '<tr><td style="padding:4px 0 0;' + t + 'font-size:14px;line-height:1.5;color:' + C.muted + '">GTM and AI sales operations</td></tr>' +
    '<tr><td style="padding:10px 0 0;' + t + 'font-size:14px;line-height:1.5">' +
      '<a href="' + CONFIG.siteUrl + '" style="color:' + C.ink + ';text-decoration:underline">morardavid.github.io</a>&nbsp;&nbsp;&nbsp;&nbsp;' +
      '<a href="' + CONFIG.linkedinUrl + '" style="color:' + C.ink + ';text-decoration:underline">LinkedIn</a></td></tr>' +
    '<tr><td style="padding:24px 0 0;' + t + 'font-size:12px;line-height:1.5;color:' + C.muted + '">Sent by my own automation, built with Google Apps Script. ' +
      '<a href="' + REPO_URL + '" style="color:' + C.muted + ';text-decoration:underline">See the code</a>.</td></tr>';
}

function letterHtml(focus, email) {
  const p = (html, pad) => '<tr><td style="padding:' + (pad || '0 0 16px') + ';font-family:' + FONT + ';font-size:16px;line-height:1.6;color:' + C.ink + '">' + html + '</td></tr>';
  const body = ['Hello,'].concat(letterParagraphs(focus, email)).map((x) => p(x)).join('');
  const button = '<tr><td style="padding:4px 0 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' +
    '<td bgcolor="' + C.ink + '" style="background:' + C.ink + '"><a href="' + CV_URL + '" style="display:inline-block;padding:12px 20px;font-family:' + FONT + ';font-size:14px;font-weight:500;color:' + C.bg + ';text-decoration:none">Open my CV</a></td>' +
    '</tr></table></td></tr>';
  return '<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<link href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500&display=swap" rel="stylesheet"></head>' +
    '<body style="margin:0;padding:0;background:' + C.bg + '">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + C.bg + '" style="background:' + C.bg + '"><tr><td align="center" style="padding:40px 20px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">' +
    body + button + p('Best,<br>David', '24px 0 0') + footerHtml() +
    '</table></td></tr></table></body></html>';
}

/* ---------------- Helpers ---------------- */

// Up to perAddressPerDay emails to one address in 24 hours, and a daily cap overall.
function rateLimit(sheet, email) {
  const rows = sheet.getDataRange().getValues().slice(1);
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const recent = rows.filter((r) => new Date(r[0]).getTime() > dayAgo);
  if (recent.filter((r) => r[1] === email).length >= CONFIG.perAddressPerDay) return 'rate_limited';
  if (recent.length >= CONFIG.dailyCap) return 'busy';
  return '';
}

// Works whether the script lives inside a Sheet or on its own: if there's no Sheet,
// it creates "Website leads" in your Drive once and remembers its id.
function getSpreadsheet() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  const ss = SpreadsheetApp.create('Website leads');
  props.setProperty('SHEET_ID', ss.getId());
  console.log('Created the leads Sheet: ' + ss.getUrl());
  return ss;
}

function getSheet() {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG.sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.sheetName);
    sheet.appendRow(['Time', 'Email', 'Focus', 'Notes', 'Source', 'Status', 'Sent at / error']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function isEmail(s) {
  return s.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
}

// Trims visitor text and stops it being read as a spreadsheet formula.
function clean(value, max) {
  const s = String(value || '').trim().slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------------- Run once by hand ---------------- */

// Creates the Leads tab and the 5-minute email worker. Safe to run again.
function setup() {
  getSheet();
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'sendQueued')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendQueued').timeBased().everyMinutes(5).create();
}

// Sends a test lead through the whole flow to your own inbox.
function testRun() {
  // A "+test..." alias still lands in your inbox, but counts as a new address, so the rate limit doesn't block repeat tests.
  const me = Session.getActiveUser().getEmail().replace('@', '+test' + Date.now() + '@');
  const res = doPost({ postData: { contents: JSON.stringify({ email: me, focus: 'gtm-role', source: 'test' }) } });
  console.log(res.getContent());
}
