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
    'Best,', 'David', '', '--', 'David Morard', 'GTM and AI sales operations. Remote from the Canary Islands.',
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
const MARK_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAEIAAABCCAYAAADjVADoAAAWfmNhQlgAABZ+anVtYgAAAB5qdW1kYzJwYQARABCAAACqADibcQNjMnBhAAAAFlhqdW1iAAAAR2p1bWRjMm1hABEAEIAAAKoAOJtxA3VybjpjMnBhOjVlZWMxNDc0LWI4ZTgtNDUxZC04NDU5LTY2YzRmMTc4NzdhMAAAAAOTanVtYgAAAClqdW1kYzJhcwARABCAAACqADibcQNjMnBhLmFzc2VydGlvbnMAAAAAuGp1bWIAAABEanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5pbmdyZWRpZW50LnYzAAAAABhjMnNoq4a8QnkH4TU4P1f6Av7RkgAAAGxjYm9yo2lkYzpmb3JtYXRpaW1hZ2UvcG5namluc3RhbmNlSUR4LHhtcDppaWQ6NDMyMjQ1YjMtZGZjZC00ZGU2LWFlZTEtMWYyOGFkNmZlNjE2bHJlbGF0aW9uc2hpcGhwYXJlbnRPZgAAAeJqdW1iAAAAQWp1bWRjYm9yABEAEIAAAKoAOJtxE2MycGEuYWN0aW9ucy52MgAAAAAYYzJzaJ4/YaMUU8VCHM/8BUt4KsAAAAGZY2JvcqJnYWN0aW9uc4KiZmFjdGlvbmtjMnBhLm9wZW5lZGpwYXJhbWV0ZXJzoWtpbmdyZWRpZW50c4GiY3VybHgtc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5pbmdyZWRpZW50LnYzZGhhc2hYIKCJhgPPrdRL7OfUXaAkrMvNnM6ervb+Xx7vawKczpyopGZhY3Rpb254HWNvbS5hbnRocm9waWMuY2xhdWRlLnByb3ZpZGVkanBhcmFtZXRlcnOheB9jb20uYW50aHJvcGljLm9yaWdpbi1jb25maWRlbmNlZ3Vua25vd25rZGVzY3JpcHRpb254ZkNsYXVkZSBwcm92aWRlZCB0aGlzIGZpbGUgYXQgdGhlIHJlcXVlc3Qgb2YgYSB1c2VyIGFuZCBtYXkgaGF2ZSBjcmVhdGVkIG9yIG1vZGlmaWVkIHRoZSBmaWxlIGNvbnRlbnRzLm1zb2Z0d2FyZUFnZW50oWRuYW1lZkNsYXVkZXJhbGxBY3Rpb25zSW5jbHVkZWT1AAAAyGp1bWIAAABAanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5oYXNoLmRhdGEAAAAAGGMyc2hoWcz5WBRebil6tuQzMVN0AAAAgGNib3KlY2FsZ2ZzaGEyNTZjcGFkTQAAAAAAAAAAAAAAAABkaGFzaFggQns7W7WbOtOrygieWz0No4d/tXhQvlmG22Ii9X0pM09kbmFtZW5qdW1iZiBtYW5pZmVzdGpleGNsdXNpb25zgaJlc3RhcnQYIWZsZW5ndGgZFooAAAI+anVtYgAAACdqdW1kYzJjbAARABCAAACqADibcQNjMnBhLmNsYWltLnYyAAAAAg9jYm9ypWNhbGdmc2hhMjU2aXNpZ25hdHVyZXhNc2VsZiNqdW1iZj0vYzJwYS91cm46YzJwYTo1ZWVjMTQ3NC1iOGU4LTQ1MWQtODQ1OS02NmM0ZjE3ODc3YTAvYzJwYS5zaWduYXR1cmVqaW5zdGFuY2VJRHgseG1wOmlpZDo2YWZhMTNjZS1jZDI2LTQyNDItYWI2OS03NjdjODYzMjQzYjFyY3JlYXRlZF9hc3NlcnRpb25zg6JjdXJseC1zZWxmI2p1bWJmPWMycGEuYXNzZXJ0aW9ucy9jMnBhLmluZ3JlZGllbnQudjNkaGFzaFggoImGA8+t1Evs59RdoCSsy82czp6u9v5fHu9rApzOnKiiY3VybHgqc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5hY3Rpb25zLnYyZGhhc2hYIHUplzGUuT3+za7nItE8i2qgbqZbzF6Kafi+6HZAz7UMomN1cmx4KXNlbGYjanVtYmY9YzJwYS5hc3NlcnRpb25zL2MycGEuaGFzaC5kYXRhZGhhc2hYIPnFWCFdzr/nXvmU4+XMnEMakSuJOBr1L6K2VRnitI6WdGNsYWltX2dlbmVyYXRvcl9pbmZvo2RuYW1lb0FudGhyb3BpYyBGaWxlc2d2ZXJzaW9uZTEuMC4wa3NwZWNWZXJzaW9uZTIuNC4wAAAQOGp1bWIAAAAoanVtZGMyY3MAEQAQgAAAqgA4m3EDYzJwYS5zaWduYXR1cmUAAAAQCGNib3LShFkCEqIBJhghWQIKMIICBjCCAY2gAwIBAgIUQOWgCu7COdC+uIP6BkIFPWdVEwAwCgYIKoZIzj0EAwMwSTEXMBUGA1UEChMOQW50aHJvcGljLCBQQkMxLjAsBgNVBAMTJUFudGhyb3BpYyBDb250ZW50IENyZWRlbnRpYWxzIFJvb3QgQ0EwHhcNMjYwODA3MTg0MzU2WhcNMjgwODA2MTk0MzU2WjBEMRcwFQYDVQQKEw5BbnRocm9waWMsIFBCQzEpMCcGA1UEAxMgQW50aHJvcGljIENsYXVkZSBDb250ZW50IFNpZ25pbmcwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAASYegpry1AYBRTVNL1CpTlbROnY3dey+UrsF9C3phYrATN3ZHf93Mo8RQN0KOUuOn19P4oWNFWe5n2/She9N7eTo1gwVjAOBgNVHQ8BAf8EBAMCB4AwFQYDVR0lBA4wDAYKKwYBBAGD6F4CATAMBgNVHRMBAf8EAjAAMB8GA1UdIwQYMBaAFM5R4gSBTmRbI/jjxM+aPpzB11zCMAoGCCqGSM49BAMDA2cAMGQCMDFzHRSeAXrSy1WOzkbhPZ6Km2wGTmZ/2gK18k8BQGXyqz88Rdrz6CTX9flAnYNVxgIwcF9c3fVhqmJKpi+UhasNUMko69cyX6STPfta3Q8EjyzDjzoyrol46FP6VFHhvUcJoWNwYWRZDZ4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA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';

function markBlob() {
  return Utilities.newBlob(Utilities.base64Decode(MARK_PNG_BASE64), 'image/png', 'morardavid-mark.png');
}

function markHtml(size) {
  return '<img src="cid:mark" width="' + size + '" height="' + size + '" alt="" style="display:block;width:' + size + 'px;height:' + size + 'px;border:0">';
}

function footerHtml() {
  const t = 'font-family:' + FONT + ';';
  return '<tr><td style="padding:32px 0 0"><div style="border-top:1px solid ' + C.line + ';' + z + '">&nbsp;</div></td></tr>' +
    '<tr><td style="padding:24px 0 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' +
      '<td valign="middle" style="padding-right:10px">' + markHtml(22) + '</td>' +
      '<td valign="middle" style="' + t + 'font-size:19px;font-weight:400;letter-spacing:-0.6px;color:' + C.ink + ';line-height:1">morardavid</td>' +
    '</tr></table></td></tr>' +
    '<tr><td style="padding:16px 0 0;' + t + 'font-size:14px;line-height:1.5;color:' + C.ink + '">David Morard<br>' +
      '<span style="color:' + C.muted + '">GTM and AI sales operations. Remote from the Canary Islands.</span></td></tr>' +
    '<tr><td style="padding:12px 0 0;' + t + 'font-size:14px;line-height:1.5">' +
      '<a href="' + CONFIG.siteUrl + '" style="color:' + C.ink + ';text-decoration:underline">morardavid.github.io</a>&nbsp;&nbsp;&nbsp;&nbsp;' +
      '<a href="' + CONFIG.linkedinUrl + '" style="color:' + C.ink + ';text-decoration:underline">LinkedIn</a></td></tr>' +
    '<tr><td style="padding:20px 0 0;' + t + 'font-size:12px;line-height:1.5;color:' + C.muted + '">Sent by my own automation, built with Google Apps Script. ' +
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
