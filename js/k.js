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
    addEventListener("pointermove", (e) => { tx = e.clientX; ty = e.clientY; c.classList.add("on"); c.classList.toggle("hot", !!e.target.closest("a,button,summary,select,input,label")); }, { passive: true });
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
