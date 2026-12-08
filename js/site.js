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

/* Phones: the hero's growth line becomes the progress bar. When the hero line reaches the header,
   a slim strip with the same line stays under it; the ink draws further as you scroll and lands at the end. */
{
  const mq = matchMedia("(max-width: 640px)");
  const hero = document.getElementById("hero"), fig = document.querySelector(".fig"), top = document.querySelector(".top");
  if (hero && fig && top) {
    const strip = document.createElement("div");
    strip.className = "gstrip";
    strip.setAttribute("aria-hidden", "true");
    strip.innerHTML = '<div class="in"><svg preserveAspectRatio="none"><defs><clipPath id="gclip"><rect x="0" y="-50" width="0" height="10000"/></clipPath></defs></svg><i class="g-sq"></i><i class="g-tip"></i></div>';
    document.body.appendChild(strip);
    const svg = strip.querySelector("svg"), clip = strip.querySelector("#gclip rect");
    const tip = strip.querySelector(".g-tip"), sq = strip.querySelector(".g-sq");
    let path = null, vb = null, len = 0, built = false, queued = false;
    const build = () => {
      const fin = hero.querySelector(".final");
      if (!fin) return false;
      const box = hero.getBBox ? hero.getBoundingClientRect() : null;
      vb = { w: hero.clientWidth || box.width, h: hero.clientHeight || box.height };
      svg.setAttribute("viewBox", `0 ${vb.h * 0.02} ${vb.w} ${vb.h * 0.96}`);
      const drafts = [...hero.querySelectorAll(".draft")].map((d) => `<${d.tagName} class="g-dr" ${d.getAttribute("points") ? `points="${d.getAttribute("points")}"` : `d="${d.getAttribute("d")}"`}/>`).join("");
      const d = fin.getAttribute("d");
      svg.insertAdjacentHTML("beforeend", drafts + `<path class="g-base" d="${d}"/><path class="g-ink" clip-path="url(#gclip)" d="${d}"/>`);
      path = svg.querySelector(".g-ink");
      len = path.getTotalLength();
      built = true;
      return true;
    };
    const toBox = (pt) => {
      const r = svg.getBoundingClientRect(), ir = strip.querySelector(".in").getBoundingClientRect();
      const vy0 = vb.h * 0.02, vh = vb.h * 0.96;
      return [r.left - ir.left + (pt.x / vb.w) * r.width, r.top - ir.top + ((pt.y - vy0) / vh) * r.height];
    };
    const update = () => {
      queued = false;
      if (!mq.matches) { strip.classList.remove("on"); document.body.classList.remove("handoff"); return; }
      if (!built && !build()) return;
      const hb = top.getBoundingClientRect().bottom;
      strip.style.top = hb + "px";
      const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
      const hand = fig.getBoundingClientRect().top + y - hb;
      const on = y > hand;
      strip.classList.toggle("on", on);
      document.body.classList.toggle("handoff", on);
      const f = on ? Math.max(0, Math.min(1, (y - hand) / Math.max(1, max - hand))) : 0;
      const pt = path.getPointAtLength(len * f);
      clip.setAttribute("width", pt.x + 2);
      const [tx, ty] = toBox(pt);
      tip.style.left = tx + "px"; tip.style.top = ty + "px";
      const [sx, sy] = toBox(path.getPointAtLength(len));
      sq.style.left = sx + "px"; sq.style.top = sy + "px";
      strip.classList.toggle("end", f > 0.995);
    };
    const ask = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", () => { built = false; svg.querySelectorAll("path,polyline").forEach((n) => n.remove()); ask(); });
    mq.addEventListener("change", ask);
    setTimeout(ask, 300);
  }
}
