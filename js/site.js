{
  const cfg = window.SITE_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

  /* ---------- hero: the signal line ---------- */
  // Final line: a bottom turn, then a long trim up to the right.
  const finalPath = (W, H) =>
    `M${W * .02} ${H * .62} C${W * .14} ${H * .62} ${W * .2} ${H * .88} ${W * .36} ${H * .86} S${W * .74} ${H * .3} ${W * .96} ${H * .06}`;
  // Drafts: the same intent snapped to the dots, rougher the earlier they are.
  const draftPts = (W, H, j, seed, snap) => {
    let s = seed;
    const r = () => ((s = s * 16807 % 2147483647) / 2147483647 - .5);
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      let x = W * .02 + t * W * .94;
      let y = H * .62 + H * .24 * Math.sin(Math.PI * Math.min(t * 1.8, 1)) - H * .56 * Math.max(0, (t - .32) / .68) ** 1.3 + r() * H * j;
      x = Math.round(x / snap[0]) * snap[0];
      y = Math.round(y / snap[1]) * snap[1];
      pts.push([x, y]);
    }
    return pts;
  };
  const poly = (pts) => "M" + pts.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" L");
  const hero = $("hero");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const drawHero = () => {
    const W = hero.clientWidth, H = hero.clientHeight;
    if (!W) return;
    const cols = W < 560 ? 20 : 40, rows = 12, dx = W / cols, dy = H / rows;
    const R = Math.max(1.2, Math.min(dx, dy) * .07);
    let out = "";
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++)
      out += `<circle class="dt" cx="${(c * dx).toFixed(1)}" cy="${(r * dy).toFixed(1)}" r="${R.toFixed(2)}"/>`;
    [.34, .24, .16, .09].forEach((j, i) => {
      const pts = draftPts(W, H, j, 11 + i * 7, [dx, dy]);
      out += `<path class="draft" style="animation-delay:${(i * .18).toFixed(2)}s" d="${poly(pts)}"/>`;
      if (i === 3) out += pts.map((p) => `<circle class="hit" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${(R * 1.8).toFixed(2)}"/>`).join("");
    });
    const d = finalPath(W, H);
    out += `<path class="final" style="animation-delay:.9s" d="${d}"/>`;
    out += `<rect class="land" style="animation-delay:3.1s" x="${W * .96 - 5}" y="${H * .06 - 5}" width="10" height="10"/>`;
    if (!still) out += `<circle class="travel" opacity="0" cx="0" cy="0" r="${(R * 3.2).toFixed(2)}"><set attributeName="opacity" to="1" begin="3.4s"/><animateMotion dur="9s" begin="3.4s" repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines=".45 0 .2 1" path="${d}"/></circle>`;
    hero.innerHTML = out;
    hero.querySelectorAll("path").forEach((p) => p.style.setProperty("--len", Math.ceil(p.getTotalLength())));
  };
  let lastW = 0;
  const heroObserver = new ResizeObserver(() => {
    if (Math.abs(hero.clientWidth - lastW) > 40) { lastW = hero.clientWidth; drawHero(); }
  });
  heroObserver.observe(hero);

  /* ---------- summary workflow trace ---------- */
  const list = $("traceList"), title = $("traceTitle"), note = $("traceNote");
  const DEFAULT_STEPS = [...list.children].map((li) => li.textContent);

  function renderSteps(labels) {
    list.innerHTML = "";
    for (const label of labels) {
      const li = document.createElement("li");
      li.textContent = label;
      list.appendChild(li);
    }
    return [...list.children];
  }

  // Runs the summary workflow and lights up each step. Used by the form and by the agent.
  async function runSummary({ email, focus, notes }) {
    title.textContent = "Workflow running";
    note.textContent = "";
    const items = renderSteps(DEFAULT_STEPS);
    const demo = !cfg.summaryWebhookUrl;

    // The request goes out while the first steps run, so the trace shows real waiting.
    const request = demo
      ? wait(2600).then(() => ({ ok: true, demo: true }))
      : fetch(cfg.summaryWebhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, focus, notes: notes || "", source: "website" }),
        }).then(async (r) => ({ ok: r.ok, ...(await r.json().catch(() => ({}))) }))
          .catch(() => ({ ok: false }));

    for (let i = 0; i < items.length - 1; i++) {
      items[i].className = "run";
      await wait(650);
      items[i].className = "done";
    }
    const last = items[items.length - 1];
    last.className = "run";
    const res = await request;

    if (res.ok) {
      if (Array.isArray(res.steps) && res.steps.length) {
        renderSteps(res.steps.map(String)).forEach((li) => (li.className = "done"));
      } else {
        last.className = "done";
      }
      title.textContent = res.demo ? "Workflow preview" : "Done. Check your inbox";
      note.textContent = res.demo
        ? "Preview mode: the live workflow isn't connected yet, so no email was sent."
        : `Sent to ${email}. It can take a minute to arrive.`;
    } else {
      last.className = "fail";
      title.textContent = "The workflow didn't finish";
      note.textContent = res.error === "rate_limited"
        ? "You've already asked for a summary today. Message me on LinkedIn instead."
        : "Nothing was sent. Try again in a minute, or message me on LinkedIn.";
    }
    return res.ok ? "Summary sent." : "Sending failed.";
  }

  const form = $("summaryForm"), err = $("fErr"), send = $("fSend");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("fEmail").value.trim();
    if (!emailOk(email)) {
      err.textContent = "Enter a full email address, like you@company.com.";
      $("fEmail").focus();
      return;
    }
    err.textContent = "";
    send.disabled = true;
    // On phones the trace sits below the form: bring it into view so the run is visible.
    if (matchMedia("(max-width: 900px)").matches) $("trace").scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    send.textContent = "Sending";
    await runSummary({ email, focus: $("fRole").value });
    send.disabled = false;
    send.textContent = cfg.summaryWebhookUrl ? "Email me the summary" : "Preview the workflow";
  });

  /* ---------- ElevenLabs agent ---------- */
  // The agent id is public by design; usage limits live in ElevenLabs.
  if (cfg.elevenLabsAgentId) {
    const el = document.createElement("elevenlabs-convai");
    el.setAttribute("agent-id", cfg.elevenLabsAgentId);
    el.addEventListener("elevenlabs-convai:call", (event) => {
      event.detail.config.clientTools = {
        // Client tool "send_summary" in the ElevenLabs dashboard: email, focus, notes (strings).
        send_summary: async ({ email, focus, notes }) => {
          if (!emailOk(String(email || ""))) return "That email address looks incomplete. Ask the visitor to repeat it.";
          $("agent").scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
          return runSummary({ email: String(email), focus: String(focus || "gtm"), notes: String(notes || "") });
        },
      };
    });
    $("convai").appendChild(el);
    const s = document.createElement("script");
    s.src = "https://unpkg.com/@elevenlabs/convai-widget-embed";
    s.async = true;
    document.body.appendChild(s);
    $("agentStatus").textContent = "Ask my agent about my work by chat or voice, or use the form. Either way you get a summary written for your role.";
  } else {
    if (cfg.summaryWebhookUrl) {
      $("agentStatus").textContent = "Tell me what you're hiring for. A workflow picks the work that fits and emails you a one-page summary.";
    } else {
      // Honest label until the n8n webhook is live: nothing is emailed yet.
      $("agentStatus").textContent = "I'm building this workflow in n8n right now. Try it to see the steps it will run. No email is sent yet.";
      send.textContent = "Preview the workflow";
      $("traceNote").textContent = "Preview only. The live version emails you a one-page summary.";
    }
  }

  /* ---------- nav: mark the section in view ---------- */
  const navLinks = [...document.querySelectorAll(".nav a")];
  const sections = navLinks.map((a) => document.querySelector(a.getAttribute("href"))).filter(Boolean);
  const navObserver = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      navLinks.forEach((a) => a.setAttribute("aria-current", String(a.getAttribute("href") === "#" + e.target.id)));
    }
  }, { rootMargin: "-45% 0px -50% 0px" });
  sections.forEach((s) => navObserver.observe(s));

  /* ---------- builds: swipe cards on phones ---------- */
  const list2 = $("buildList"), cards = [...list2.querySelectorAll(".build")];
  const prev = $("bPrev"), next = $("bNext"), count = $("bCount"), bdots = [...$("bDots").children];
  const current = () => {
    const x = list2.scrollLeft;
    let best = 0;
    cards.forEach((c, i) => { if (Math.abs(c.offsetLeft - list2.offsetLeft - x) < Math.abs(cards[best].offsetLeft - list2.offsetLeft - x)) best = i; });
    return best;
  };
  const goTo = (i) => {
    const c = cards[Math.max(0, Math.min(cards.length - 1, i))];
    list2.scrollTo({ left: c.offsetLeft - list2.offsetLeft - parseFloat(getComputedStyle(list2).paddingLeft), behavior: still ? "auto" : "smooth" });
  };
  const sync = () => {
    const i = current();
    bdots.forEach((d, j) => d.classList.toggle("on", j === i));
    count.textContent = `${i + 1} of ${cards.length}`;
    prev.disabled = i === 0;
    next.disabled = i === cards.length - 1;
  };
  prev.addEventListener("click", () => goTo(current() - 1));
  next.addEventListener("click", () => goTo(current() + 1));
  list2.addEventListener("keydown", (e) => {
    if (list2.scrollWidth <= list2.clientWidth) return;
    if (e.key === "ArrowRight") { e.preventDefault(); goTo(current() + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); goTo(current() - 1); }
  });
  list2.addEventListener("scroll", sync, { passive: true });
  sync();

  /* ---------- CV downloads: mark files that aren't uploaded yet ---------- */
  for (const a of document.querySelectorAll("[data-cv]")) {
    fetch(a.getAttribute("href"), { method: "HEAD" })
      .then((r) => { if (!r.ok) throw 0; a.setAttribute("download", ""); })
      .catch(() => {
        const span = document.createElement("span");
        span.className = "soon";
        span.textContent = "Coming soon";
        a.replaceWith(span);
      });
  }
}
