# What broke on the way

My first real build for the site. These are the parts that didn't work the first time, and what I changed.

**1. The plan was n8n, and the free server wanted a card.**
I started with self-hosted n8n on Oracle Cloud's free tier. Oracle asks for a card and a lot of personal checks, and it reclaims free servers that sit idle, which a webhook waiting for visitors does. I wanted a setup with zero cost and zero risk, so I switched to Google Apps Script. The flow is the same (trigger, validate, branch, act, log). Only the runtime changed.

**2. The web app sent visitors to a Google sign-in page.**
The first deployment had access set to my account only, so anyone else hit a login wall. Fix: redeploy with access set to *Anyone*. Lesson: test a public endpoint from a browser that isn't logged in.

**3. The browser refused to send the request (CORS).**
Apps Script can't answer the browser's preflight check, which a JSON request triggers. Sending the same JSON as `text/plain` makes it a simple request with no preflight. Apps Script also always answers HTTP 200, so errors travel in the body as `ok: false`.

**4. `setup` crashed: "Cannot read properties of null".**
The script assumed it lived inside a Google Sheet. I'd created it on its own. Fix: the script now creates its own Sheet the first time and remembers its id in Script Properties, so it works either way.

**5. "No email arrived."**
Twice. First because I kept running `doPost` (the default in the editor's Run menu) instead of `setup`, so the email trigger never existed. Then because I ran the sender 46 seconds after the test lead, and the code deliberately holds emails for 3 minutes. Both times the execution log showed what had actually run. Lesson: read the log before changing code. (Later I dropped the hold altogether: the email now goes out instantly, and the worker only retries failures.)

**6. "I deployed" but the site still ran old code.**
Every "New deployment" in Apps Script creates a new URL, and the site was still calling the first one. Then a new version was published before the latest code was saved. Fix: one deployment only, updated with Edit > New version after saving. Test the live URL, not the editor.
