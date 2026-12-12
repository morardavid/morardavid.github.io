{
  /* Round 22: the light (no portrait). Your mark fills the hero as a halftone field (one ink colour,
     dot size the only variable, swelling toward one red square). On arrival the light spreads from the square,
     then the dots near it resolve into your portrait. Scroll and the portrait dissolves back into the light,
     and the field settles into the quiet brand grid. A tap or click on the field swaps face and light. */
  const fig = document.querySelector(".fig");
  const cv = document.createElement("canvas"); cv.id = "field"; cv.setAttribute("role", "img");
  cv.setAttribute("aria-label", "David's mark, a field of dots swelling toward one red square");
  fig.appendChild(cv);
  const ctx = cv.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FN = 44, F = "";
  const FV = [];
  const fAt = (u, v) => { // bilinear sample of the portrait, u, v in 0..1
    if (u < 0 || v < 0 || u > 1 || v > 1) return 0;
    const x = u * (FN - 1), y = v * (FN - 1), x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(FN - 1, x0 + 1), y1 = Math.min(FN - 1, y0 + 1), fx = x - x0, fy = y - y0;
    const g = (a, b) => FV[b * FN + a];
    return (g(x0, y0) * (1 - fx) + g(x1, y0) * fx) * (1 - fy) + (g(x0, y1) * (1 - fx) + g(x1, y1) * fx) * fy;
  };
  let W = 0, H = 0, P = 0, cols = 0, rows = 0, ox = 0, oy = 0, dpr = 1, ink = "#31261D", red = "#C8102E";
  let dots = [], sq = [0, 0], sqp = [0, 0], face = null, rx = 0, ry = 0, cx = 0, cy = 0, tx = 0, ty = 0;
  let born = performance.now(), want = 0, flip = performance.now() + 900, cur = 0, lastKey = "";
  const ease = (a) => a * a * (3 - 2 * a);
  const build = () => {
    W = fig.clientWidth; H = fig.clientHeight; if (!W) return;
    dpr = Math.min(2, devicePixelRatio || 1); cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(document.documentElement); ink = cs.getPropertyValue("--ink").trim() || ink;
    const phone = W < 560;
    P = phone ? 17 : 24; cols = Math.floor(W / P); rows = Math.floor(H / P);
    ox = (W - (cols - 1) * P) / 2; oy = (H - (rows - 1) * P) / 2;
    sq = [cols - 3, 1]; sqp = [ox + sq[0] * P, oy + sq[1] * P];
    // the portrait sits under the light: a square as tall as the field, its top-right corner at the red square
    const S = phone ? Math.min(W, H) : H * 1.02;
    face = phone ? { x: (W - S) / 2, y: (H - S) / 2, s: S } : { x: sqp[0] + P * 1.5 - S, y: oy - P * .5, s: S };
    rx = sqp[0] - P * (phone ? 6 : 9); ry = sqp[1] + P * (phone ? 6 : 6); tx = cx = rx; ty = cy = ry;
    dots = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (c === sq[0] && r === sq[1]) continue;
      const x = ox + c * P, y = oy + r * P;
      const fv = 0;
      dots.push([x, y, fv, Math.hypot(x - sqp[0], y - sqp[1])]);
    }
    lastKey = "";
  };
  const draw = (now) => {
    if (!W) { requestAnimationFrame(draw); return; }
    const vh = innerHeight, b = fig.getBoundingClientRect();
    const sp = still ? 0 : Math.min(1, Math.max(0, (vh * .55 - b.top - b.height * .2) / (vh * .55))); // scroll away from the hero
    const t = still ? 1 : Math.min(1, (now - born) / 1700);                                          // light spreads on arrival
    // face amount: develops after the light has spread, swaps on tap, dissolves as you scroll
    const ft = still ? 1 : Math.min(1, Math.max(0, (now - flip) / 1600));
    cur = want ? ft : 1 - ft;
    cx += (tx - cx) * .06; cy += (ty - cy) * .06;
    const key = [Math.round(t * 200), Math.round(cur * 400), Math.round(sp * 300), Math.round(cx), Math.round(cy), W, H].join();
    if (key !== lastKey) {
      lastKey = key;
      ctx.clearRect(0, 0, W, H); ctx.fillStyle = ink;
      const Rc = Math.min(W * .5, H * 1.05), diag = Math.hypot(W, H);
      for (const [x, y, fv, dl] of dots) {
        const reach = Math.max(0, Math.min(1, (t * 1.25 * diag - dl) / (P * 6)));
        const k = Math.max(0, 1 - Math.hypot(x - cx, (y - cy) * 1.15) / Rc);
        const base = Math.max(.12, .9 * Math.pow(k, 1.3));
        // the portrait develops outward from the light: near dots first
        const local = ease(Math.max(0, Math.min(1, cur * 1.6 - (dl / diag) * .9)));
        const fs = Math.max(.12, .98 * fv);
        let s = base + (fs - base) * local;
        // settle: as you scroll, every dot eases to the small brand grid size
        s = s + (.12 - s) * ease(sp);
        const r = s * P * .5 * reach;
        if (r < .2) continue;
        ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
      }
      const q = P * .9 * (1 - .35 * ease(sp));
      ctx.fillStyle = red; ctx.fillRect(sqp[0] - q / 2, sqp[1] - q / 2, q, q);
    }
    requestAnimationFrame(draw);
  };
  if (!still) {
    // the swell leans toward the visitor, the light stays put
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const b = cv.getBoundingClientRect();
      tx = rx + Math.max(-W * .25, Math.min(W * .1, (e.clientX - b.left - rx) * .22));
      ty = ry + Math.max(-H * .15, Math.min(H * .3, (e.clientY - b.top - ry) * .22));
    }, { passive: true });
  }
  // tap or click: swap between your face and the light
  
  const ro = new ResizeObserver(() => { if (Math.abs(fig.clientWidth - W) > 30 || Math.abs(fig.clientHeight - H) > 30 || !W) build(); });
  ro.observe(fig);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", build);
  requestAnimationFrame(draw);
}
