# Let me send you an email

The workflow behind the "Let me send you an email" form on [morardavid.github.io](https://morardavid.github.io).

A visitor leaves their email and what brings them to the site (a role, a project, or just curious). The page lights up each step while this workflow runs, and the visitor instantly gets my CV (PDF attached) with a short introduction matched to that topic.

Built with free tools only: **Google Apps Script** (hosting and logic), **Google Sheets** (lead log and rate limit), **Gmail** (sending, with the CV attached). No servers, no API keys, no card.

## How it works

```
Website form ──POST──▶ doPost (Apps Script web app)
                         ├─ 1. Check the request: valid email, 1 per address per 24 h, 40 a day in total
                         ├─ 2. Log it in the Sheet
                         ├─ 3. Write a short introduction from a template for the chosen topic
                         ├─ 4. Email it right away, with the CV PDF attached (row marked sent)
                         └─ 5. Answer the page with the steps and the introduction
                                         │
Every 5 min ──▶ sendQueued (time trigger): retries any row left "queued" after a failed send
```

The email goes out inside the web request, so it lands while the visitor is still on the page. Every request is logged first, so if Gmail or the CV download hiccups, the row is marked `queued` and the 5-minute worker retries it instead of losing the lead.

## Request and response

```
POST <web app URL>
Content-Type: text/plain;charset=utf-8

{ "email": "you@company.com", "focus": "gtm-role", "notes": "", "source": "website" }
```

`focus` is one of `gtm-role`, `ai-ops-role`, `project`, `curious` (anything else counts as `curious`). It picks the topic paragraph of the introduction. The CV is attached every time.

```json
{ "ok": true, "steps": ["Form received", "Checked the request", "Logged the request", "Wrote the introduction", "Sent the CV and introduction"], "topic": "a project", "letter": "Hello, ...", "cv": "https://morardavid.github.io/cv/david-morard-cv-light.pdf" }
```

Errors come back as `{ "ok": false, "error": "rate_limited" | "busy" | "invalid_email" | "server_error" }`.

## Set it up yourself

1. Create a project at [script.google.com](https://script.google.com) and paste `Code.gs`.
2. Run `setup` once. It creates the "Website leads" Sheet and the 5-minute trigger.
3. Run `testRun`. The test email lands in your own inbox straight away.
4. Deploy as a web app: execute as **Me**, access **Anyone**. Put the `/exec` URL in your site.

## What broke on the way

See [docs/what-broke.md](docs/what-broke.md).
