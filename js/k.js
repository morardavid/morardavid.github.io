{
  // services: one open at a time
  const acc = [...document.querySelectorAll(".acc details")];
  acc.forEach((d) => d.addEventListener("toggle", () => { if (d.open) acc.forEach((o) => o !== d && (o.open = false)); }));
  // header: an ink square travels to the section you are in (and to what you point at); on the first screen it waits as a small square
  const hd = document.querySelector(".kt"), nav = document.querySelector(".sq-nav"), blk = nav.querySelector(".sq-blk"), items = [...nav.querySelectorAll("a")];
  let cur = null, hov = null;
  const place = () => {
    const t = hov || cur; const nb = nav.getBoundingClientRect();
    items.forEach((a) => a.classList.toggle("on", a === t));
    nav.classList.toggle("rest", !t);
    if (!t) { const f = items[0].getBoundingClientRect(); blk.style.transform = `translate(${f.left - nb.left - 14}px, ${nb.height / 2 - 3}px)`; blk.style.width = "6px"; blk.style.height = "6px"; return; }
    const r = t.getBoundingClientRect();
    blk.style.transform = `translate(${r.left - nb.left}px, 0px)`; blk.style.width = r.width + "px"; blk.style.height = nb.height + "px";
  };
  const tick = () => {
    hd.classList.toggle("stuck", scrollY > 8);
    let c = null; for (const a of items) { const s = document.getElementById(a.dataset.for); if (s && s.getBoundingClientRect().top < innerHeight * .4) c = a; }
    const ct = document.getElementById("contact"), tk = document.querySelector(".kt .talk");
    const atC = ct.getBoundingClientRect().top < innerHeight * .4; tk.classList.toggle("here", atC); if (atC) c = null;
    if (c !== cur) { cur = c; items.forEach((a) => a.toggleAttribute("aria-current", a === cur)); place(); }
  };
  items.forEach((a) => { a.addEventListener("pointerenter", () => { hov = a; place(); }); a.addEventListener("focus", () => { hov = a; place(); }); a.addEventListener("blur", () => { hov = null; place(); }); });
  nav.addEventListener("pointerleave", () => { hov = null; place(); });
  addEventListener("scroll", tick, { passive: true }); addEventListener("resize", place);
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { tick(); place(); requestAnimationFrame(() => nav.classList.add("ready")); });
  // About: the words ink in as you read down the paragraph (same words, paced)
  const ink = document.querySelector(".ink-read");
  if (ink && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    ink.innerHTML = ink.textContent.trim().split(/\s+/).map((w) => `<span class="w">${w}</span>`).join(" ");
    const ws = [...ink.querySelectorAll(".w")]; let last = -1;
    const read = () => { const r = ink.getBoundingClientRect(), vh = innerHeight; const p = Math.min(1, Math.max(0, (vh * .82 - r.top) / (r.height + vh * .3)));
      const n = Math.round(p * ws.length); if (n === last) return; last = n; ws.forEach((w, i) => w.classList.toggle("lit", i < n)); };
    addEventListener("scroll", read, { passive: true }); read();
  }
  // cursor: a small ink square that follows softly and opens into a frame over anything you can press
  const c = document.querySelector(".cur");
  if (c && matchMedia("(hover: hover) and (pointer: fine)").matches && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    let x = -50, y = -50, tx = -50, ty = -50;
    addEventListener("pointermove", (e) => { tx = e.clientX; ty = e.clientY; c.classList.add("on"); c.classList.toggle("hot", !!e.target.closest("a,button,summary,select,input,label,.node")); }, { passive: true });
    document.addEventListener("pointerleave", () => c.classList.remove("on"));
    const loop = () => { x += (tx - x) * .22; y += (ty - y) * .22; c.style.transform = `translate(${x}px,${y}px)`; requestAnimationFrame(loop); };
    loop();
  }
}
// reveals: blocks rise into place once as they enter, staggered within each section
{
  const rm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const groups = [...document.querySelectorAll(".row:not(.r-hero), .foot .fine")];
  const io = rm ? null : new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
  groups.forEach((g) => {
    const items = g.matches(".fine") ? [g] : [...g.querySelectorAll(":scope > .tile > :not(.sr), :scope > .tile.t-mq")];
    items.forEach((el, i) => { if (rm) return; el.classList.add("rv"); el.style.setProperty("--d", (i * 0.08).toFixed(2) + "s"); io.observe(el); });
  });
  // the last lines on the page sit in the margin zone: show whatever is left once the bottom is reached
  if (!rm) addEventListener("scroll", () => { if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) document.querySelectorAll(".rv:not(.in)").forEach((el) => el.classList.add("in")); }, { passive: true });
}
// workflow: click a step to open its details beside the canvas, like a node panel in n8n
{
  const panel = document.getElementById("nodePanel"), canvas = document.querySelector(".t-trace .canvas");
  if (panel && canvas) {
    const more = [
      "Your email and your answer to “What brings you here?” leave this page as one small message to my Google Apps Script web app. Nothing else is collected, and no cookies are set.",
      "The script checks that the address looks real, and allows one request per address a day, with a cap of 40 a day overall. If a check fails, nothing is sent.",
      "A new row in a private Google Sheet: time, email, topic and status. It is how I see who asked and whether the email went out.",
      "The introduction is matched to what brings you here, and to your company when you use a work email.",
      "Sent from my Gmail through Apps Script, with my CV attached as a PDF. It usually lands within seconds, and a reply comes straight to me.",
      "Nothing is sent, and the page shows the reason, for example an address that does not look right or a second request on the same day."
    ];
    const nodes = [...canvas.querySelectorAll(".node")];
    const order = [...canvas.querySelectorAll("#traceList > li"), document.getElementById("nStop")];
    let open = null, down = null;
    const show = (n) => {
      const i = order.indexOf(n); if (i < 0) return;
      nodes.forEach((m) => m.classList.toggle("sel", m === n));
      panel.querySelector(".np-tool").innerHTML = n.querySelector(".nt").innerHTML;
      panel.querySelector(".np-t").textContent = n.querySelector("b").textContent;
      panel.querySelector(".np-s").textContent = n.querySelector(".ns").textContent;
      panel.querySelector(".np-d").textContent = more[i];
      panel.hidden = false; requestAnimationFrame(() => panel.classList.add("on")); open = n;
    };
    const hide = () => { panel.classList.remove("on"); nodes.forEach((m) => m.classList.remove("sel")); open = null; setTimeout(() => { if (!open) panel.hidden = true; }, 400); };
    nodes.forEach((n) => {
      n.tabIndex = 0; n.setAttribute("role", "button");
      n.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
      n.addEventListener("click", (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return; open === n ? hide() : show(n); });
      n.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open === n ? hide() : show(n); } });
    });
    panel.querySelector(".np-x").addEventListener("click", hide);
    addEventListener("keydown", (e) => { if (e.key === "Escape" && open) hide(); });
  }
}

// round 42: the wordmark's red i-dot rises, spins once and drops back when you point at the name
{
  const w = document.querySelector(".wmk"), d = w && w.querySelector(".idot-r");
  if (d) { w.addEventListener("pointerenter", () => { if (!d.classList.contains("hop")) d.classList.add("hop"); }); d.addEventListener("animationend", () => d.classList.remove("hop")); }
}
// round 42: the path runs like the workflow. The line grows down, each square lights up in ink as the line reaches it, and only now turns red
{
  const tl = document.querySelector(".t-path .tl");
  if (tl) {
    const lis = [...tl.children], rm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    tl.classList.add("tl-anim");
    if (rm) lis.forEach((li) => li.classList.add("lit"));
    else {
      const fill = document.createElement("i");
      fill.className = "tl-fill"; fill.setAttribute("aria-hidden", "true");
      tl.append(fill);
      // centre of each chapter's square on the line
      const ys = () => lis.map((li) => { const a = getComputedStyle(li, "::after"); return li.offsetTop + parseFloat(a.top) + parseFloat(a.height) / 2; });
      let pos = 0; // where the red square is, in chapters (0 = first, 3 = now)
      const at = (f) => { const y = ys(), i = Math.min(y.length - 2, Math.floor(f)), k = f - i, v = y[i] + (y[i + 1] - y[i]) * k; return { v, y0: y[0] }; };
      const set = (f) => { pos = f; const { v, y0 } = at(Math.min(f, lis.length - 1)); fill.style.top = y0 + "px"; fill.style.height = Math.max(0, v - y0) + "px"; };
      const ease = (k) => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const go = (a, b, ms) => new Promise((res) => { const t0 = performance.now(); const f = (n) => { const k = Math.min(1, (n - t0) / ms); set(a + (b - a) * ease(k)); k < 1 ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); });
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      set(0);
      const play = async () => {
        await wait(200); lis[0].classList.add("lit");
        for (let i = 1; i < lis.length; i++) { await wait(320); await go(i - 1, i, 850); lis[i].classList.add("lit"); }
      };
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); play(); } }, { rootMargin: "0px 0px -35% 0px" });
      io.observe(tl);
      addEventListener("resize", () => set(pos));
    }
  }
}
