const REST = { wght: 350, wdth: 80 };
const NEAR = { wght: 800, wdth: 100 };

export function axesFor(distance, radius) {
  if (!(radius > 0) || distance >= radius) return { ...REST };
  const t = 1 - Math.max(distance, 0) / radius;
  const k = t * t * (3 - 2 * t);
  return {
    wght: Math.round(REST.wght + (NEAR.wght - REST.wght) * k),
    wdth: Math.round((REST.wdth + (NEAR.wdth - REST.wdth) * k) * 10) / 10,
  };
}

function splitLetters(word) {
  const letters = [...word.textContent.trim()].map((char) => {
    const span = document.createElement("span");
    span.className = "hero__letter";
    span.setAttribute("aria-hidden", "true");
    span.textContent = char;
    return span;
  });
  word.replaceChildren(...letters);
  return letters;
}

export function initHero(root) {
  if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const letters = [...root.querySelectorAll("[data-hero-word]")].flatMap(splitLetters);
  const state = letters.map(() => ({ ...REST }));
  let centers = [];
  let pointer = null;
  let frame = 0;
  let relaxTimer = 0;

  const measure = () => {
    const box = root.getBoundingClientRect();
    centers = letters.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 };
    });
  };

  const paint = () => {
    frame = 0;
    const radius = Math.max(240, innerWidth * 0.28);
    let moving = false;

    letters.forEach((el, i) => {
      const target = pointer
        ? axesFor(Math.hypot(centers[i].x - pointer.x, centers[i].y - pointer.y), radius)
        : REST;
      const now = state[i];
      now.wght += (target.wght - now.wght) * 0.18;
      now.wdth += (target.wdth - now.wdth) * 0.18;
      if (Math.abs(target.wght - now.wght) > 0.5 || Math.abs(target.wdth - now.wdth) > 0.05) moving = true;
      el.style.fontVariationSettings = `"wght" ${now.wght.toFixed(0)}, "wdth" ${now.wdth.toFixed(1)}`;
    });

    if (moving) frame = requestAnimationFrame(paint);
  };

  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };

  const aim = (event) => {
    clearTimeout(relaxTimer);
    const box = root.getBoundingClientRect();
    pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
    schedule();
  };

  const relax = (delay = 0) => {
    clearTimeout(relaxTimer);
    relaxTimer = setTimeout(() => {
      pointer = null;
      schedule();
    }, delay);
  };

  root.addEventListener("pointermove", aim);
  root.addEventListener("pointerdown", aim);
  root.addEventListener("pointerleave", () => relax());
  root.addEventListener("pointerup", (e) => e.pointerType === "touch" && relax(700));
  root.addEventListener("pointercancel", () => relax(300));

  addEventListener("resize", () => {
    measure();
    schedule();
  });
  document.fonts.ready.then(() => {
    measure();
    schedule();
  });
  measure();
  schedule();
}
