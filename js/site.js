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
    $("agentStatus").textContent = "Ask about my work by chat or voice, or use the form. Either way, you get a one-page summary written for your role.";
  } else {
    if (cfg.summaryWebhookUrl) {
      $("agentStatus").textContent = "Tell me what you're hiring for. A workflow picks the work that fits and emails you a one-page summary.";
    } else {
      // Honest label until the n8n webhook is live: nothing is emailed yet.
      $("agentStatus").textContent = "I'm building this workflow in n8n right now. Try it to see each step it will run. No email is sent yet.";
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

  /* ---------- builds: tap to open on phones ---------- */
  const phone = matchMedia("(max-width: 640px)");
  const builds = [...document.querySelectorAll(".builds > .build")];
  builds.forEach((b, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btoggle";
    btn.id = "btoggle" + i;
    const title = document.createElement("span");
    title.textContent = b.querySelector("h3").textContent;
    const sum = document.createElement("small");
    sum.textContent = b.dataset.sum || "";
    title.appendChild(sum);
    btn.appendChild(title);
    btn.addEventListener("click", () => {
      const open = b.classList.toggle("open");
      btn.setAttribute("aria-expanded", String(open));
    });
    b.prepend(btn);
  });
  const setMode = () => {
    builds.forEach((b, i) => {
      const btn = b.querySelector(".btoggle");
      b.classList.toggle("js-acc", phone.matches);
      // First build starts open so it's clear there's more inside.
      b.classList.toggle("open", phone.matches ? i === 0 : true);
      btn.setAttribute("aria-expanded", String(b.classList.contains("open")));
    });
  };
  phone.addEventListener("change", setMode);
  setMode();

  /* ---------- CV chooser ---------- */
  const cvOpen = $("cvOpen"), cvPick = $("cvPick"), cvGet = $("cvGet");
  cvOpen.addEventListener("click", () => {
    cvPick.hidden = false;
    cvOpen.setAttribute("aria-expanded", "true");
    cvPick.querySelector("input:checked").focus();
  });
  $("cvClose").addEventListener("click", () => {
    cvPick.hidden = true;
    cvOpen.setAttribute("aria-expanded", "false");
    cvOpen.focus();
  });
  const cvUpdate = () => {
    const style = cvPick.querySelector("input[name=cvStyle]:checked").value;
    const photo = cvPick.querySelector("input[name=cvPhoto]:checked").value;
    cvGet.href = `cv/david-morard-cv-${style}${photo}.pdf`;
    cvGet.textContent = `Download ${style}${photo ? ", with photo" : ""} PDF`;
  };
  cvPick.addEventListener("change", cvUpdate);
  cvUpdate();
}

/* Path: four chapters on the signal line */
{
  const svg = document.getElementById("road");
  if (svg) {
    const NS = "http://www.w3.org/2000/svg";
    const draw = () => {
      const W = svg.clientWidth, H = svg.clientHeight;
      if (!W) return;
      const step = W / Math.max(16, Math.round(W / 26)), rows = 6, dy = H / rows;
      const snapX = (x) => Math.round(x / step) * step, snapY = (y) => Math.round(y / dy) * dy;
      let out = "";
      for (let y = 0; y <= H + 0.5; y += dy) for (let x = 0; x <= W + 0.5; x += step) out += `<circle class="dt" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.5"/>`;
      const ys = [0.75, 0.61, 0.42, 0.18];
      const stops = ys.map((f, i) => [W * (i + 0.5) / 4, H * f]);
      const land = [W * 0.96, H * 0.12];
      const drafts = [[0.66, 0.84, 0.5, 0.66, 0.33, 0.66, 0.33, 0.33], [0.84, 0.66, 0.66, 0.33, 0.66, 0.5, 0.17, 0.5]];
      drafts.forEach((d) => { out += `<polyline class="dr" points="${d.map((f, i) => `${snapX(W * (i + 0.2) / 8).toFixed(1)},${snapY(H * f).toFixed(1)}`).join(" ")}"/>`; });
      const pts = [[W * 0.015, H * 0.66], ...stops, land];
      let d = `M${pts[0][0]} ${pts[0][1]}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
        const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
        d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
      }
      out += `<path class="fin" id="roadLine" d="${d}"/>`;
      out += stops.slice(0, 3).map((p) => `<circle class="st" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="6"/>`).join("");
      out += `<rect class="rland" x="${(land[0] - 7).toFixed(1)}" y="${(land[1] - 7).toFixed(1)}" width="14" height="14"/>`;
      svg.innerHTML = out;
    };
    draw();
    let w = svg.clientWidth;
    new ResizeObserver(() => { if (Math.abs(svg.clientWidth - w) > 20) { w = svg.clientWidth; draw(); } }).observe(svg);
    // Draw the line once when it scrolls into view
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window) {
      const line = () => svg.querySelector("#roadLine");
      const l = line();
      if (l) { const len = l.getTotalLength(); l.style.strokeDasharray = len; l.style.strokeDashoffset = len; }
      const io = new IntersectionObserver((es) => {
        if (es.some((e) => e.isIntersecting)) {
          const p = line();
          if (p) { p.style.transition = "stroke-dashoffset 1.6s cubic-bezier(.3,.1,.2,1)"; p.style.strokeDashoffset = 0; }
          io.disconnect();
        }
      }, { threshold: 0.5 });
      io.observe(svg);
    }
  }
}
