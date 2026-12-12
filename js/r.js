(() => {
  // sections appear once as they arrive (headings and rows, no blur)
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const els = [...document.querySelectorAll("main .band:not(.hero) h2, main .band:not(.hero) .work > li, .canvas, .tl > li, #contact .sec > div > *")];
  els.forEach((el) => el.classList.add("rv"));
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
  els.forEach((el) => io.observe(el));
})();
