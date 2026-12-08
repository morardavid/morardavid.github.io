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

/* Path: the signal line is the timeline. Each stop is a moment; drafts wander while exploring, then settle. */
{
  const road = document.getElementById("road") && document.querySelector(".road");
  if (road) {
    const CH = [
      { v: "Building", y: "2006 to 2016", carry: "Precision and systems", s: [["Technical training"], ["Building robots"]] },
      { v: "Exploring", y: "2016 to 2025", carry: "People, languages, operations", s: [["Seasons in hospitality"], ["Founding a travel brand"], ["Managing a surf camp"]] },
      { v: "Selling", y: "2025 to 2026", carry: "Quota and real conversations", s: [["SDR"], ["AE, closing deals", "177% of quota"]] },
      { v: "Engineering sales", y: "2026 to now", carry: "All of it, in one job", s: [["AI sales ops", "building AI agents that sell"]] }
    ];
    const $ = (id) => document.getElementById(id);
    $("roadHd").innerHTML = CH.map((c) => `<div><h3>${c.v}</h3><span>${c.y}</span></div>`).join("");
    $("roadCarry").innerHTML = CH.map((c) => `<div><small>Carried forward</small><p>${c.carry}</p></div>`).join("");
    $("roadPhone").innerHTML = CH.map((c, i) => `<div class="c"><h3>${c.v}</h3><span>${c.y}</span><ul>${c.s.map((s) => `<li class="${i === 3 ? "now" : ""}">${s[0]}${s[1] ? `<small>${s[1]}</small>` : ""}</li>`).join("")}</ul><p class="cf">Carried forward: ${c.carry}</p></div>`).join("");
    const stops = [];
    CH.forEach((c, i) => c.s.forEach((s, k) => stops.push({
      x: 0.25 * i + 0.25 * (k + (c.s.length === 1 ? 0.35 : 0.5)) / c.s.length + (c.s.length === 1 ? 0 : -0.02), t: s[0], sub: s[1] })));
    const ys = [0.86, 0.78, 0.70, 0.61, 0.52, 0.41, 0.30, 0.15];
    stops.forEach((s, i) => { s.y = ys[i]; });
    const svg = $("road"), stage = $("roadStage");
    const draw = () => {
      const W = stage.clientWidth, H = stage.clientHeight;
      if (!W || !H) return;
      const step = W / Math.round(W / 26), dy = H / 10;
      let o = "";
      for (let y = 0; y <= H + 0.5; y += dy) for (let x = 0; x <= W + 0.5; x += step) o += `<circle class="dt" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.5"/>`;
      const sx = (f) => (Math.round(f * W / step) * step).toFixed(1), sy = (f) => (Math.round(f * H / dy) * dy).toFixed(1);
      const drafts = [
        [[.02, .9], [.12, .8], [.22, .9], [.3, .5], [.38, .9], [.45, .4], [.52, .6], [.62, .3], [.72, .4], [.78, .2], [.83, .14]],
        [[.02, .8], [.12, .9], [.22, .7], [.3, .9], [.38, .4], [.45, .8], [.52, .4], [.62, .4], [.72, .2], [.78, .3], [.83, .2]]
      ];
      drafts.forEach((d) => { o += `<polyline class="dr" points="${d.map((p) => sx(p[0]) + "," + sy(p[1])).join(" ")}"/>`; });
      const pts = [[0.015, 0.86], ...stops.map((s) => [s.x, s.y])].map((p) => [p[0] * W, p[1] * H]);
      let d = `M${pts[0][0]} ${pts[0][1]}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
        d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
      }
      o += `<path class="fin" id="roadLine" d="${d}"/>`;
      const delay = (i) => (0.15 + 2.2 * (i + 1) / (stops.length + 1)).toFixed(2) + "s";
      stops.forEach((s, i) => { if (i < stops.length - 1) o += `<circle class="st" style="--d:${delay(i)}" cx="${(s.x * W).toFixed(1)}" cy="${(s.y * H).toFixed(1)}" r="5.5"/>`; });
      const last = stops[stops.length - 1];
      o += `<rect class="rland" style="--d:2.3s" x="${(last.x * W - 7).toFixed(1)}" y="${(last.y * H - 7).toFixed(1)}" width="14" height="14"/>`;
      svg.innerHTML = o;
      const f = $("roadLine"), len = f.getTotalLength();
      f.style.setProperty("--len", len); f.style.strokeDasharray = len;
      stage.querySelectorAll(".rlb").forEach((n) => n.remove());
      stops.forEach((s, i) => {
        const n = document.createElement("span");
        n.className = "rlb" + (i === stops.length - 1 ? " end" : "");
        n.style.left = (s.x * W) + "px"; n.style.top = (s.y * H) + "px";
        n.style.setProperty("--d", delay(i));
        n.innerHTML = s.t + (s.sub ? `<small>${s.sub}</small>` : "");
        stage.appendChild(n);
      });
    };
    road.classList.add("pre");
    draw();
    let w = stage.clientWidth;
    new ResizeObserver(() => { const nw = stage.clientWidth; if (Math.abs(nw - w) > 20 || (nw && !w)) { w = nw; draw(); } }).observe(stage);
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => {
        if (es.some((e) => e.isIntersecting)) { road.classList.add("go"); requestAnimationFrame(() => road.classList.remove("pre")); io.disconnect(); }
      }, { threshold: 0.4 });
      io.observe(road);
    } else road.classList.remove("pre");
  }
}

/* Phones: the left grid line fills with ink as you scroll, the lava dot rides its tip,
   each section is a stop, and the line lands in a square beside the LinkedIn link. */
{
  const mq = matchMedia("(max-width: 640px)");
  const rail = document.createElement("div");
  rail.className = "srail";
  rail.setAttribute("aria-hidden", "true");
  rail.innerHTML = "<i class=\"fill\"></i><i class=\"tip\"></i><i class=\"sq\"></i>";
  document.body.appendChild(rail);
  const fill = rail.querySelector(".fill"), tip = rail.querySelector(".tip"), sq = rail.querySelector(".sq");
  const secs = ["agent", "builds", "cv", "path"].map((id) => document.getElementById(id)).filter(Boolean);
  const stops = secs.map(() => { const s = document.createElement("i"); s.className = "stop"; rail.appendChild(s); return s; });
  const link = document.querySelector("#contact .link");
  let queued = false;
  const update = () => {
    queued = false;
    if (!mq.matches || !link) return;
    const y = scrollY, H = innerHeight, max = document.documentElement.scrollHeight - H;
    const lr = link.getBoundingClientRect(), end = lr.top + y + lr.height / 2;
    sq.style.top = end + "px";
    const base = y + H * 0.62;
    const at = Math.min(end, base + (max > 0 ? y / max : 1) * Math.max(0, end - (max + H * 0.62)));
    fill.style.height = at + "px";
    tip.style.top = at + "px";
    secs.forEach((s, i) => {
      const k = s.querySelector(".k") || s;
      const top = k.getBoundingClientRect().top + y + 10;
      stops[i].style.top = top + "px";
      stops[i].classList.toggle("on", top <= at);
    });
    rail.classList.toggle("done", at >= end - 1);
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask);
  mq.addEventListener("change", ask);
  document.addEventListener("click", () => setTimeout(ask, 60));
  if (document.fonts) document.fonts.ready.then(ask);
  ask();
}
