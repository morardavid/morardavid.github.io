(() => {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const far = document.createElement("div"); far.className = "far"; document.body.prepend(far);

  /* reveals: headings rise line by line, everything else rises in reading order */
  $$("main h2, footer h2").forEach((h) => { h.innerHTML = `<span class="ln"><span>${h.innerHTML}</span></span>`; });
  $$(".sec, .htop").forEach((sec) => {
    let i = 0;
    $$(".k, p, .work li, .summary > *, .tl li, .reach, .lede > *", sec).forEach((el) => {
      if (el.closest(".canvas") || el.closest(".cvpick") || el.closest(".ln") || el.classList.contains("rv") || el.classList.contains("err") || el.classList.contains("status") || el.closest(".work li, .tl li") !== el && el.closest(".work li, .tl li")) return;
      el.classList.add("rv"); el.style.setProperty("--d", (Math.min(i++, 8) * .07).toFixed(2) + "s");
    });
  });
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { root: document, rootMargin: "0px 0px -10% 0px" });
  $$(".rv, .ln, .sec").forEach((e) => (still ? e.classList.add("in") : io.observe(e)));
  if (still) return;

  /* smooth, weighted scrolling */
  let lenis = null;
  if (window.Lenis) {
    lenis = new Lenis({ lerp: .085, wheelMultiplier: .9, autoRaf: false });
    $$('a[href^="#"]').forEach((a) => a.addEventListener("click", (e) => { const t = document.querySelector(a.getAttribute("href")); if (t) { e.preventDefault(); lenis.scrollTo(t, { offset: -64 }); } }));
  }

  const top = document.querySelector(".top"), h1 = document.querySelector(".hero h1"), lede = document.querySelector(".lede");
  const hero = document.getElementById("hero"), heroSec = document.querySelector(".hero");
  const canvas = document.querySelector(".canvas"), nodes = $$(".canvas .node");
  const tl = document.querySelector(".tl"), tli = $$(".tl li");
  const rows = $$(".work li, .tl li"), mq = document.getElementById("mq");
  let last = scrollY, vel = 0, mqx = 0, ran = true, tilt = 0, cxp = 0, cy = 0;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // once, when the board has landed: a dry run lights the steps in order (nothing is sent)
  const dryRun = async () => {
    ran = true;
    const list = $$("#traceList > li"), wires = $$(".wires path");
    for (let i = 0; i < list.length; i++) { list[i].classList.add("run"); await wait(450); list[i].classList.replace("run", "done"); if (wires[i] && i < list.length - 1) wires[i].classList.add("on"); }
    await wait(1800);
    list.forEach((n) => n.classList.remove("done")); wires.forEach((p) => p.classList.remove("on"));
  };

  // busy while a run is going, live once the last step is done (cleared when the form is reset)
  if (canvas) {
    const list = [...document.querySelectorAll("#traceList > li")], lastN = list[list.length - 1];
    new MutationObserver(() => {
      const any = list.some((n) => /run|done|fail/.test(n.className));
      canvas.classList.toggle("busy", any);
      canvas.classList.toggle("live", !!lastN && lastN.classList.contains("done"));
    }).observe(document.getElementById("traceList"), { subtree: true, attributes: true, attributeFilter: ["class"] });
  }
  const frame = (t) => {
    if (lenis) lenis.raf(t);
    const y = scrollY, vh = innerHeight, H = document.documentElement.scrollHeight - vh;
    vel += ((y - last) - vel) * .2; last = y;
    top.style.setProperty("--pg", (y / Math.max(1, H)).toFixed(4));
    far.style.backgroundPosition = `0 ${(-y * .25).toFixed(1)}px`;

    // hero: name drifts back, the signal plane tilts away
    const hp = clamp(y / Math.max(1, heroSec.offsetHeight * .9));
    if (hp < 1 || h1.style.opacity !== "0.100") {
      h1.style.transform = `translate3d(0,${(y * .22).toFixed(1)}px,0)`;
      h1.style.opacity = (1 - hp * .9).toFixed(3);
      lede.style.transform = `translate3d(0,${(y * .1).toFixed(1)}px,0)`;
      hero.style.transform = `rotateX(${(ease(hp) * 52).toFixed(2)}deg) translate3d(0,${(hp * 40).toFixed(1)}px,${(-hp * 160).toFixed(1)}px)`;
      hero.style.opacity = (1 - hp * .6).toFixed(3);
    }

    // focus band: rows are fully inked as they cross the middle of the screen
    // (focus band removed: dimming rows made them look disabled)

    // workflow board: one quiet entrance (rises into place once), then it stays still.
    // Steps never move on scroll; they only change when someone sends the form.
    if (canvas && !canvas.dataset.in) {
      const b = canvas.getBoundingClientRect(), p = ease(clamp((vh - b.top) / (vh * .6)));
      canvas.style.transform = p >= 1 ? "" : `translate3d(0,${((1 - p) * 40).toFixed(1)}px,0)`;
      canvas.style.opacity = (.2 + .8 * p).toFixed(3);
      if (p >= 1) { canvas.dataset.in = "1"; canvas.style.opacity = ""; }
    }

    // timeline rail fills toward the middle of the screen; the red square lights only when you reach now
    if (tl) {
      const b = tl.getBoundingClientRect(), p = clamp((vh * .55 - b.top) / b.height);
      tl.style.setProperty("--tp", p.toFixed(4));
      tli.forEach((li) => li.classList.toggle("past", li.getBoundingClientRect().top + 14 < vh * .55));
    }

    // tools banner: a slow drift that answers your scroll speed and direction
    if (mq) { mqx -= .45 + vel * .35; const w = mq.scrollWidth / 2; if (w) { mqx %= w; if (mqx > 0) mqx -= w; } mq.style.transform = `translate3d(${mqx.toFixed(1)}px,0,0)`; }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})();
