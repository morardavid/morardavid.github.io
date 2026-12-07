# website.me

David Morard's showcase site. Plain HTML, CSS and JavaScript, no build step, served by GitHub Pages.

## What's here
- `index.html`, `css/site.css`, `js/site.js`: the site.
- `js/config.js`: the two public settings (ElevenLabs agent id, n8n webhook URL). No secrets ever go in this repo.
- `cv/`: the downloadable CV PDFs. The site shows "Coming soon" for any file that isn't here yet. Expected names: `david-morard-cv-light.pdf`, `-light-photo.pdf`, `-dark.pdf`, `-dark-photo.pdf`, `-ats.pdf`.
- `agent/`: the agent's system prompt and knowledge base, kept here so changes are versioned.

## Run locally
```
python3 -m http.server 8000
```
Then open http://localhost:8000.

## Publish
Settings > Pages > Deploy from a branch > `main`, folder `/ (root)`. The site goes live at https://morardavid.github.io/website.me/.

## The summary workflow (n8n)
The form and the agent's `send_summary` tool both POST to the webhook in `config.js`:

```json
{ "email": "you@company.com", "focus": "gtm", "notes": "", "source": "website" }
```

`focus` is one of `gtm`, `ai-agents`, `revops`, `enablement`.

The workflow should answer with JSON:

```json
{ "ok": true, "steps": ["Webhook received", "Checked rate limit", "Picked 3 projects", "Wrote summary", "Sent email"] }
```

or `{ "ok": false, "error": "rate_limited" }` with a 429 status.

Suggested nodes: Webhook (POST, respond with Respond to Webhook node, CORS allowed origin `https://morardavid.github.io`) → validate email and rate limit by email/IP (one per day) → pick content for `focus` → write the summary (template, or an LLM node) → send email (Gmail or SMTP) → log the lead (Google Sheet or HubSpot) → Respond to Webhook.

## The ElevenLabs agent
1. Create an agent, paste `agent/system-prompt.md`, upload `agent/knowledge.md`.
2. Add a client tool named `send_summary` with string parameters `email`, `focus`, `notes`, and "wait for response" on.
3. Make the agent public, add `morardavid.github.io` to the allowed hosts, and set a monthly usage cap.
4. Put the agent id in `js/config.js`.
