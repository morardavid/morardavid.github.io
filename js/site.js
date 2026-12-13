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

  /* ---------- summary workflow: nodes and connectors ---------- */
  const list = $("traceList"), title = $("traceTitle"), note = $("traceNote");
  const nodes = [...list.children], stop = $("nStop"), canvas = list.parentElement;
  const wires = canvas.querySelector(".wires"), NS = "http://www.w3.org/2000/svg";
  const GATE = 1; // the check node; its "no" branch leads to nStop
  let paths = [], ports = [];

  function drawWires() {
    const c = canvas.getBoundingClientRect(), stack = matchMedia("(max-width: 900px)").matches;
    const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left - c.left, t: b.top - c.top, r: b.right - c.left, b: b.bottom - c.top, w: b.width, h: b.height }; };
    wires.innerHTML = ""; paths = []; ports = [];
    const link = (a, b, label, mode) => {
      const A = r(a), B = r(b); let x1, y1, x2, y2;
      if (mode === "down") { x1 = A.l + A.w / 2; y1 = A.b; x2 = B.l + B.w / 2; y2 = B.t; }
      else { x1 = A.r; y1 = A.t + A.h / 2; x2 = B.l - 5; y2 = B.t + B.h / 2; } /* round 42: wires leave from the middle and arrive with an arrow */
      const p = document.createElementNS(NS, "path");
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      p.setAttribute("d", mode === "down" ? `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}` : `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`);
      wires.appendChild(p);
      const q = document.createElementNS(NS, "rect"); q.setAttribute("x", x1 - 3.5); q.setAttribute("y", y1 - 3.5); q.setAttribute("width", 7); q.setAttribute("height", 7); wires.appendChild(q);
      const ar = document.createElementNS(NS, "polygon");
      ar.setAttribute("points", mode === "down" ? `${x2 - 4.5},${y2 - 6} ${x2 + 4.5},${y2 - 6} ${x2},${y2}` : `${x2},${y2 - 4.5} ${x2},${y2 + 4.5} ${x2 + 5},${y2}`);
      if (mode === "down") p.setAttribute("d", `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2 - 6}`);
      wires.appendChild(ar); const pr = [q, ar];
      if (label) { const t = document.createElementNS(NS, "text"); t.textContent = label; t.setAttribute("x", mode === "down" ? x1 + 14 : mx); t.setAttribute("y", mode === "down" ? my + 4 : y1 - 9); wires.appendChild(t); }
      return { p, pr };
    };
    for (let i = 0; i < nodes.length - 1; i++) { const w = link(nodes[i], nodes[i + 1], i === GATE ? "yes" : "", stack ? "down" : "side"); paths.push(w.p); ports.push(w.pr); }
    const s = link(nodes[GATE], stop, "no", stack ? "side" : "down"); paths.push(s.p); ports.push(s.pr);
    // keep the current state after a resize
    nodes.forEach((n, i) => { if (i < nodes.length - 1 && n.classList.contains("done") && nodes[i + 1].className.match(/run|done/)) wireOn(i); });
    if (stop.classList.contains("done")) wireOn(paths.length - 1);
  }
  function wireOn(i) { paths[i].classList.add("on"); ports[i].forEach((q) => q.classList.add("on")); }
  // A lava dot travels along a connector while the next step starts.
  function pulse(i, ms) {
    const p = paths[i]; if (!p || still) return wait(ms);
    /* round 42: the wire inks in behind the red square as it travels, so you see the data move */
    const ink = p.cloneNode(); ink.setAttribute("class", "flow"); wires.appendChild(ink);
    const dot = document.createElementNS(NS, "rect"); dot.setAttribute("width", 8); dot.setAttribute("height", 8); dot.setAttribute("class", "pulse"); wires.appendChild(dot);
    const L = p.getTotalLength(), t0 = performance.now(); ms = Math.max(ms, 650);
    ink.style.strokeDasharray = L; ink.style.strokeDashoffset = L;
    const ease = (k) => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    return new Promise((res) => { const f = (now) => { const k = Math.min(1, (now - t0) / ms), e = ease(k), pt = p.getPointAtLength(L * e); ink.style.strokeDashoffset = L * (1 - e); dot.setAttribute("x", pt.x - 4); dot.setAttribute("y", pt.y - 4); if (k < 1) requestAnimationFrame(f); else { dot.remove(); ink.remove(); res(); } }; requestAnimationFrame(f); });
  }
  const reset = () => { nodes.forEach((n) => (n.className = "node" + (nodes.indexOf(n) === GATE ? " gate" : ""))); stop.className = "node alt"; drawWires(); };
  const setN = (n, s) => { n.classList.remove("run", "done", "fail"); if (s) n.classList.add(s); };
  addEventListener("resize", () => drawWires());
  // Drag the steps on the dot grid (desktop with a mouse only). A step's top-left corner always sits on a dot.
  {
    const fine = matchMedia("(hover: hover) and (pointer: fine) and (min-width: 901px)");
    const resetBtn = $("fReset"), all = [...nodes, stop], GRID = 1, DOT0 = 0; /* round 40: keep the even layout; steps move freely */
    const off = new Map(all.map((n) => [n, { x: 0, y: 0 }]));
    const place = (n) => { const o = off.get(n); n.style.transform = o.x || o.y ? `translate(${o.x}px,${o.y}px)` : ""; };
    const snap = (v) => Math.round((v - DOT0) / GRID) * GRID + DOT0;
    const rel = (n) => { const c = canvas.getBoundingClientRect(), r = n.getBoundingClientRect(); return { x: r.left - c.left - canvas.clientLeft, y: r.top - c.top - canvas.clientTop, w: r.width, h: r.height, cw: canvas.clientWidth, ch: canvas.clientHeight }; };
    // Move a step so its corner lands on the dot nearest to (x, y), kept inside the canvas.
    const moveTo = (n, x, y) => {
      const p = rel(n), o = off.get(n);
      const maxX = snap(p.cw - p.w - DOT0) > p.cw - p.w ? snap(p.cw - p.w - DOT0) - GRID : snap(p.cw - p.w - DOT0);
      const maxY = snap(p.ch - p.h - DOT0) > p.ch - p.h ? snap(p.ch - p.h - DOT0) - GRID : snap(p.ch - p.h - DOT0);
      const tx = Math.max(DOT0, Math.min(maxX, snap(x))), ty = Math.max(DOT0, Math.min(maxY, snap(y)));
      o.x += tx - p.x; o.y += ty - p.y; place(n);
    };
    const snapAll = () => {
      all.forEach((n) => { off.set(n, { x: 0, y: 0 }); place(n); });
      if (fine.matches) all.forEach((n) => { const p = rel(n); moveTo(n, p.x, p.y); });
      drawWires();
    };
    all.forEach((n) => n.addEventListener("pointerdown", (e) => {
      if (!fine.matches || e.button !== 0) return;
      e.preventDefault(); n.setPointerCapture(e.pointerId); n.classList.add("drag");
      const p0 = rel(n), sx = e.clientX, sy = e.clientY;
      const move = (ev) => { moveTo(n, p0.x + ev.clientX - sx, p0.y + ev.clientY - sy); drawWires(); };
      const up = () => { n.classList.remove("drag"); n.removeEventListener("pointermove", move); n.removeEventListener("pointerup", up); resetBtn.hidden = false; };
      n.addEventListener("pointermove", move); n.addEventListener("pointerup", up);
    }));
    resetBtn.addEventListener("click", () => { snapAll(); resetBtn.hidden = true; });
    fine.addEventListener("change", snapAll);
    addEventListener("resize", () => { if (resetBtn.hidden) snapAll(); });
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(snapAll, 50));
  }
  document.fonts && document.fonts.ready.then(drawWires);
  drawWires();

  // Runs the summary workflow and lights up each node. Used by the form and by the agent.
  // The brand mark stays still for now (a single light pulse from the red square may come later).
  function markThink() {}

  async function runSummary(args) {
    markThink(true);
    try { return await runSummaryInner(args); } finally { markThink(false); }
  }

  async function runSummaryInner({ email, focus, notes }) {
    title.textContent = "Running.";
    note.textContent = "";
    reset();
    const demo = !cfg.summaryWebhookUrl;

    // The request goes out while the first steps run, so the canvas shows real waiting.
    const request = demo
      ? wait(2600).then(() => ({ ok: true, demo: true }))
      : fetch(cfg.summaryWebhookUrl, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ email, focus, notes: notes || "", source: "website" }),
        }).then(async (r) => ({ ...(await r.json().catch(() => ({ ok: false }))) }))
          .catch(() => ({ ok: false }));

    setN(nodes[0], "run"); await wait(500); setN(nodes[0], "done");
    await pulse(0, 450); wireOn(0);
    setN(nodes[GATE], "run");
    const res = await request; // the check is where the server answers
    if (!res.ok) {
      setN(nodes[GATE], "fail");
      await pulse(paths.length - 1, 450); wireOn(paths.length - 1);
      setN(stop, "done");
      title.textContent = "The workflow stopped";
      note.textContent = res.error === "rate_limited"
        ? "You've already asked today. Check your inbox, or message me on LinkedIn."
        : res.error === "invalid_email"
        ? "That email doesn't look complete. Check it and try again."
        : "Nothing was sent. Try again in a minute, or message me on LinkedIn.";
      return "Sending failed.";
    }
    setN(nodes[GATE], "done");
    for (let i = GATE + 1; i < nodes.length; i++) {
      await pulse(i - 1, 450); wireOn(i - 1);
      setN(nodes[i], "run"); await wait(550); setN(nodes[i], "done");
    }
    title.textContent = res.demo ? "Done." : "Done. Check your inbox.";
    note.textContent = res.demo
      ? "Preview mode: the live workflow isn't connected yet, so no email was sent."
      : (Array.isArray(res.steps) && /queued/i.test(String(res.steps[res.steps.length - 1] || ""))
        ? `Queued for ${email}. It should arrive within a few minutes.`
        : `Sent to ${email}. Check your inbox.`);
    // count a real send in the visitor stats (no email or personal data is sent to the counter)
    if (!res.demo && window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: "form-sent", title: "Workflow form sent", event: true });
    return "Summary sent.";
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
    send.textContent = cfg.summaryWebhookUrl ? "Send me the CV" : "Send me the CV";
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
          return runSummary({ email: String(email), focus: String(focus || "curious"), notes: String(notes || "") });
        },
      };
    });
    $("convai").appendChild(el);
    const s = document.createElement("script");
    s.src = "https://unpkg.com/@elevenlabs/convai-widget-embed";
    s.async = true;
    document.body.appendChild(s);
    $("agentStatus").textContent = "Pick a topic and the workflow emails you a short note on my work.";
  } else {
    if (cfg.summaryWebhookUrl) {
      $("agentStatus").textContent = "Pick a topic and the workflow emails you a short note on my work.";
    } else {
      // Honest label until the Apps Script web app is live: nothing is emailed yet.
      $("agentStatus").textContent = "I'm building this workflow in Google Apps Script right now. Try it to see each step it will run. No email is sent yet.";
      $("traceNote").textContent = "Preview only: no email is sent yet.";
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
    cvGet.href = `https://morardavid.github.io/cv/david-morard-cv-${style}${photo}.pdf`;
    cvGet.textContent = `Download ${style}${photo ? ", with photo" : ""} PDF`;
  };
  cvPick.addEventListener("change", cvUpdate);
  cvUpdate();
}

/* Path: four chapters under the signal line. Desktop draws the line once; phones pan sideways
   through the chapters as you scroll down, and the line grows with them. */
{
  const road = document.getElementById("road-wrap"), svg = document.getElementById("road");
  if (road && svg) {
    const pin = road.querySelector(".hzpin"), track = road.querySelector(".hztrack");
    const dots = [...road.querySelectorAll(".hzdots i")], num = road.querySelector(".hzn"), chs = [...road.querySelectorAll(".chapters>li")];
    const bar = road.querySelector(".hzbar");
    if (bar) pin.insertBefore(bar, track);
    const mq = matchMedia("(max-width: 900px)"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let line = null, len = 0, mode = "";
    const draw = () => {
      const W = svg.clientWidth, H = svg.clientHeight;
      if (!W || !H) return;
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
        d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
      }
      out += `<path class="fin" d="${d}"/>`;
      out += stops.slice(0, 3).map((p) => `<circle class="st" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="6"/>`).join("");
      out += `<rect class="rland" x="${(land[0] - 7).toFixed(1)}" y="${(land[1] - 7).toFixed(1)}" width="14" height="14"/>`;
      svg.innerHTML = out;
      line = svg.querySelector(".fin"); len = line.getTotalLength();
      line.style.strokeDasharray = len;
    };

    /* phones: sideways pan */
    let pt = 64, pw = 0, span = 0;
    const SEG = 3.8; // scroll units: one per chapter change, and 0.8 of rest on the last chapter
    const layout = () => {
      const top = document.querySelector(".top"), strip = document.querySelector(".gstrip");
      pt = (top ? top.offsetHeight : 0) + (strip && getComputedStyle(strip).display !== "none" ? strip.offsetHeight : 0);
      pw = pin.clientWidth - 36; // the next chapter peeks in from the right
      track.style.width = pw * 4 + "px";
      // pin only as tall as the chapters, centred in the space under the header
      road.style.setProperty("--pt", (pt + Math.max(12, (innerHeight - pt - pin.offsetHeight) / 2)) + "px");
      span = innerHeight * 2.1; // 3 glides plus a hold on the last chapter before the page moves on
      road.style.height = (pin.offsetHeight + span) + "px";
    };
    const pan = () => {
      if (mode !== "hz") return;
      const y = -road.getBoundingClientRect().top;
      const t = Math.min(3, Math.max(0, y / span * SEG)), k = Math.min(2, Math.floor(t)), u = Math.min(1, Math.max(0, (t - k - 0.45) / 0.55));
      const f = (k + (t >= 3 ? 1 : u * u * (3 - 2 * u))) / 3; // hold each chapter, then glide to the next
      track.style.transform = `translateX(${(-f * pw * 3).toFixed(1)}px)`;
      const i = Math.min(3, Math.round(f * 3));
      dots.forEach((d, k) => d.classList.toggle("on", k === i));
      chs.forEach((c, k) => c.classList.toggle("on", k === i));
      if (num) num.textContent = `${i + 1} of 4`;
    };
    let ticking = false;
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; pan(); }); } };

    /* desktop: draw once when it scrolls into view */
    let io = null;
    const setup = () => {
      const want = mq.matches && !still ? "hz" : "flat";
      if (io) { io.disconnect(); io = null; }
      road.classList.toggle("hz", want === "hz");
      if (want === "hz") { layout(); } else { road.style.height = ""; track.style.width = ""; track.style.transform = ""; }
      mode = want;
      draw();
      if (want === "hz") pan();
      else if (line && !still && "IntersectionObserver" in window) {
        line.style.strokeDashoffset = len;
        io = new IntersectionObserver((es) => {
          if (es.some((e) => e.isIntersecting)) { line.style.transition = "stroke-dashoffset 1.6s cubic-bezier(.3,.1,.2,1)"; line.style.strokeDashoffset = 0; io.disconnect(); }
        }, { threshold: 0.5 });
        io.observe(svg);
      }
    };
    setup();
    addEventListener("scroll", onScroll, { passive: true });
    /* a sideways swipe jumps to the next or previous chapter */
    let sx = 0, sy = 0;
    pin.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    pin.addEventListener("touchend", (e) => {
      if (mode !== "hz") return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      const y = -road.getBoundingClientRect().top, cur = Math.round(Math.min(3, Math.max(0, y / span * SEG)));
      const to = Math.min(3, Math.max(0, cur + (dx < 0 ? 1 : -1)));
      scrollTo({ top: road.getBoundingClientRect().top + scrollY + span * (to + 0.1) / SEG, behavior: "smooth" });
    }, { passive: true });
    let lw = innerWidth;
    addEventListener("resize", () => { if (Math.abs(innerWidth - lw) > 20 || mq.matches !== (mode === "hz")) { lw = innerWidth; setup(); } });
    if (document.fonts) document.fonts.ready.then(() => { if (mode === "hz") { layout(); pan(); } });
  }
}

/* Phones: a plain reading-progress bar under the header. */
{
  const bar = document.createElement("div");
  bar.className = "pbar"; bar.setAttribute("aria-hidden", "true");
  document.body.appendChild(bar);
  const top = document.querySelector(".top");
  let q = false;
  const set = () => { q = false; const max = document.documentElement.scrollHeight - innerHeight; bar.style.top = (top ? top.offsetHeight : 0) + "px"; bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`; };
  addEventListener("scroll", () => { if (!q) { q = true; requestAnimationFrame(set); } }, { passive: true });
  addEventListener("resize", set); set();
}

/* copy email */
document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copied"; } catch { b.textContent = b.dataset.copy; }
  setTimeout(() => (b.textContent = "Copy email"), 2000);
}));
