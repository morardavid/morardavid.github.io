(() => {
  document.documentElement.classList.add("glass-" + ((new URLSearchParams(location.search).get("glass") || "frost").toLowerCase()));
  /* Round 5: the dot grid becomes a space (X, Y and Z). The signal line is drawn through it as you scroll,
     and the camera travels with it. Near dots are big and dark, far dots small and faint. One red: the tip,
     then the square where the line lands. */
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const $$ = (q) => [...document.querySelectorAll(q)];
  $$("#builds .work li, .summary, .cvpick, #path .sec > div, #contact .sec > div").forEach((el) => el.classList.add("pane-g"));
  const lab = (new URLSearchParams(location.search).get("lab") || "a").toLowerCase();
  document.documentElement.classList.add("lab-" + lab);
  const secs = $$(".sec").filter((s) => s.querySelector(":scope > .k") && s.querySelector("h2"));
  const alignLabels = () => secs.forEach((s) => {
    const k = s.querySelector(":scope > .k"), h = s.querySelector("h2");
    k.style.paddingTop = ""; k.style.marginTop = "";
    if (lab === "a" || innerWidth < 700) return;
    const d = h.getBoundingClientRect().top - k.getBoundingClientRect().top;
    if (lab === "b") k.style.paddingTop = Math.max(0, d) + "px";
    if (lab === "c") k.style.marginTop = Math.max(0, d + 6) + "px";
  });
  addEventListener("load", alignLabels); addEventListener("resize", alignLabels); setTimeout(alignLabels, 600); setTimeout(alignLabels, 2000);
  if (lab === "c") {
    const tick = () => { secs.forEach((s) => { const b = s.getBoundingClientRect(), vh = innerHeight; const p = Math.min(1, Math.max(0, (vh * .5 - b.top) / Math.max(1, b.height))); s.querySelector(":scope > .k").style.setProperty("--rp", p.toFixed(3)); }); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  const old = document.getElementById("light"); if (old) old.remove();

  const cv = document.createElement("canvas"); cv.id = "space"; cv.setAttribute("aria-hidden", "true");
  document.body.prepend(cv);
  const ctx = cv.getContext("2d");
  let W = 0, H = 0, dpr = 1, ink = "#2E2017", red = "#C8102E", pts = [], small = false;
  const NX = 7, NY = 4, NZ = 30, NZS = 20;
  const size = () => {
    dpr = Math.min(innerWidth < 700 ? 1.5 : 2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; small = W < 700;
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(document.documentElement); ink = cs.getPropertyValue("--ink").trim();
    pts = [];
    const nx = small ? 4 : NX;
    for (let z = 0; z <= (small ? NZS : NZ); z++) for (let y = -NY; y <= NY; y++) for (let x = -nx; x <= nx; x++) pts.push([x * 1.6, y * 1.6, z * (small ? 2.45 * NZ / NZS : 2.45)]);
  };
  size(); addEventListener("resize", size);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", size);

  // the line: a bottom turn, then a long climb up and to the right, travelling deep into the space
  const ZL = NZ * 2.45 - 4;
  const line = (s) => {
    const x = -7 + 14 * s + 2.2 * Math.sin(s * Math.PI * 1.5);
    const dip = Math.sin(Math.PI * Math.min(s * 2.4, 1)) * 2.4;
    const y = 1.2 + dip - 7.4 * Math.pow(Math.max(0, (s - .28) / .72), 1.25);
    return [x * (small ? .55 : 1), y * 1.9, 1 + s * ZL];
  };
  const N = 260, L = Array.from({ length: N + 1 }, (_, i) => line(i / N));

  let mx = 0, my = 0, cmx = 0, cmy = 0, prog = 0;
  if (fine) addEventListener("pointermove", (e) => { mx = (e.clientX / W - .5) * 2; my = (e.clientY / H - .5) * 2; }, { passive: true });

  // the slot: the full stop of the contact heading
  const h2c = document.querySelector("#contact h2");
  const holder = h2c.querySelector(".ln > span") || h2c;
  holder.innerHTML = holder.innerHTML.replace(/talk\.\s*$/, 'talk<span class="stop" aria-hidden="true"></span>');
  const stop = h2c.querySelector(".stop") || (() => { const sp = document.createElement("span"); sp.className = "stop"; holder.appendChild(sp); return sp; })();
  const dot = document.createElement("i"); dot.className = "rdot"; dot.setAttribute("aria-hidden", "true"); cv.after(dot);
  const pane = document.querySelector("#contact .sec > div");
  // a second copy of the dot in front of the glass: the dot crosses over as it starts its approach,
  // so it never pops from blurred to sharp

  const wf = document.querySelector(".canvas");
  const draw = () => {
    const Hd = document.documentElement.scrollHeight - innerHeight;
    const target = still ? 1 : Math.min(1, Math.max(0, scrollY / Math.max(1, Hd)));
    prog += (target - prog) * .12;
    cmx += (mx - cmx) * .05; cmy += (my - cmy) * .05;
    // at the top you see the line from the side, as the familiar signal line; as you scroll the camera
    // swings round behind it and travels along it into the space
    const s = .1 + prog * .9, tip = line(s);
    const a = Math.min(1, prog * 5), e = a * a * (3 - 2 * a);
    const mid = [0, -.5, ZL * .5];
    const tx = mid[0] + (tip[0] * (small ? .85 : .45) - mid[0]) * e + cmx * 1.4 * e;
    const ty = mid[1] + (tip[1] * (small ? .6 : .35) - mid[1]) * e + cmy * .9;
    const tz = mid[2] + (tip[2] + 1 - mid[2]) * e;
    const D = 64 + (14 - 64) * e;
    const yawB = (small ? .14 : .38) - prog * (small ? .08 : .22);
    const yaw = -.82 + (yawB + .82) * e + cmx * .08, pitch = .34 - .24 * e + cmy * .05;
    const fA = W * (small ? 1.1 : .62), fB = Math.min(W, H) * (small ? 1.05 : .95), f = fA + (fB - fA) * e;
    const cx = W * (.5 + (small ? 0 : .06) * e), cy = H * ((small ? .6 : .7) + (.5 - (small ? .6 : .7)) * e);
    const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const near = D - 26, far = D + 30;
    const P = (p) => { const x = p[0] - tx, y = p[1] - ty, z = p[2] - tz; const x1 = x * cyw - z * syw, z1 = x * syw + z * cyw; const y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp + D; if (z2 < .6) return null; const k = f / z2; return [cx + x1 * k, cy + y1 * k, z2, k]; };
    const fogOf = (z) => Math.max(0, Math.min(1, 1 - (z - near) / (far - near)));
    // immersive once: after the first screen the space settles away and the flat dot grid takes over
    const calm = still ? 1 : Math.min(1, Math.max(0, (scrollY - innerHeight * .45) / (innerHeight * .55)));
    const frost = document.documentElement.classList.contains("glass-frost"), cvCalm = frost ? Math.min(.6, calm) : calm;
    cv.style.opacity = (1 - cvCalm).toFixed(3);
    document.documentElement.style.setProperty("--calm", calm.toFixed(3));
    // frozen: once you have left the landing view, the space is drawn one last time and then kept as a still
    // picture behind the frost (no redrawing while you read; much lighter on phones)
    const freeze = frost && calm >= 1 && cv.dataset.frozen;
    if (frost && calm >= 1) cv.dataset.frozen = "1"; else delete cv.dataset.frozen;
    if (cvCalm >= 1 || freeze) {
      if (!freeze && !cv.dataset.off) { ctx.clearRect(0, 0, W, H); cv.dataset.off = "1"; }
      stop.classList.toggle("lit", stop.getBoundingClientRect().top < innerHeight * .85);
      dot.style.opacity = 0;
      if (!still) requestAnimationFrame(draw);
      return;
    }
    delete cv.dataset.off;
    ctx.clearRect(0, 0, W, H);
    // the light: one red square in the space (where the path used to land). Dots swell toward it, like the mark.
    const Lt = [L[N][0] * .8, -4.8, L[N][2] - 6], lq = P(Lt), RL = 13;
    const endF = 1 - .55 * Math.min(1, Math.max(0, (prog - .78) / .2));
    ctx.fillStyle = ink;
    for (const p of pts) {
      const q = P(p); if (!q || q[2] > far) continue;
      if (q[0] < -20 || q[0] > W + 20 || q[1] < -20 || q[1] > H + 20) continue;
      const fog = fogOf(q[2]), nr = Math.min(1, Math.max(0, (q[2] - 3) / 7)) * endF;
      const kl = Math.max(0, 1 - Math.hypot(p[0] - Lt[0], p[1] - Lt[1], (p[2] - Lt[2]) * .7) / RL), sw = Math.pow(kl, 1.3);
      ctx.globalAlpha = Math.min(.85, (.03 + .26 * fog * fog) * nr * (.35 + .65 * e) + .6 * sw * Math.max(fog, .5));
      const r = Math.min((2.4 + 4.8 * sw) * (.6 + .4 * endF), Math.max(.6, .05 * q[3] * (1 + (64 / 14 - 1) * (1 - e)) * (1 + 2.4 * sw)));
      ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // the red dot: round at the start, its corners sharpen as you read, and it lands as the full stop of "Let's talk."
    const m = Math.min(1, Math.max(0, (prog - .12) / .8)), mE = m * m * (3 - 2 * m);
    const sb = stop.getBoundingClientRect(), vh = innerHeight;
    // the approach is split in two: the dot lands as the full stop, then the square grows into the whole
    // contact pane and turns it into red glass (the light fills the place where we talk)
    const endTop = sb.top + (Hd - scrollY), span = Math.max(120, Math.min(vh * .62, vh * .92 - endTop - 4)), went = vh * .92 - sb.top;
    const land = still ? 1 : Math.min(1, Math.max(0, went / (span * .35))), lE = land * land * (3 - 2 * land);
    const g0 = still ? 1 : Math.min(1, Math.max(0, (went - span * .42) / (span * .58))), gE = g0 * g0 * (3 - 2 * g0);
    // it stays where it lives, in the middle of the space and behind the glass (so it never sits on top of
    // words), steps back while the workflow runs (one red per view), then travels to the slot and comes into focus
    const st = lq ? 0 : 1;
    const sx = W * .5, sy = H * .5, szS = small ? 9 : 12;
    let hide = 0;
    if (wf) { const b = wf.getBoundingClientRect(); const c = (b.top + b.height / 2) / vh; hide = Math.max(0, Math.min(1, 1.6 - Math.abs(c - .5) * 2.4)) * (b.bottom > 0 && b.top < vh ? 1 : 0); }
    const hx = lq ? lq[0] : sx, hy = lq ? lq[1] : sy, sz0 = lq ? Math.min(22, Math.max(10, .5 * lq[3])) : szS;
    const px = hx + (sx - hx) * st, py = hy + (sy - hy) * st, ps = sz0 + (szS - sz0) * st;
    const x = px + (sb.left + sb.width / 2 - px) * lE, yy = py + (sb.top + sb.height / 2 - py) * lE, sz = ps + (sb.width - ps) * lE;
    const fade = 1 - Math.min(1, Math.max(0, (vh - sb.top) / (vh * .5)));
    dot.style.opacity = (fade * (1 - hide) * (1 - calm)).toFixed(3);
    dot.style.width = dot.style.height = ps.toFixed(1) + "px";
    dot.style.borderRadius = (ps / 2 * (1 - mE)).toFixed(2) + "px";
    dot.style.transform = `translate(${(px - ps / 2).toFixed(1)}px,${(py - ps / 2).toFixed(1)}px)`;
    stop.classList.toggle("lit", sb.top < vh * .85);
    if (!still) requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);

})();
