// Clay-like deformation for icon buttons: squash on press, lean and stretch
// toward the finger while held, jiggle back on release. One document-level
// listener covers every button that contains an icon.

const MAX_SHIFT = 7;

let active: HTMLElement | null = null;
let startX = 0;
let startY = 0;
let rect: DOMRect | null = null;
let frame = 0;
let pending: PointerEvent | null = null;

function apply(e: PointerEvent) {
  if (!active || !rect) return;
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  // Where the finger is on the button, -1..1 on each axis.
  const nx = Math.max(-1, Math.min(1, (e.clientX - cx) / (rect.width / 2)));
  const ny = Math.max(-1, Math.min(1, (e.clientY - cy) / (rect.height / 2)));
  // How far the finger has dragged since touching down.
  const dx = Math.max(-40, Math.min(40, e.clientX - startX));
  const dy = Math.max(-40, Math.min(40, e.clientY - startY));

  // Pressed clay flattens and widens; dragging stretches it along the drag.
  const sx = 1.1 + Math.abs(dx) / 260 - Math.abs(dy) / 500;
  const sy = 0.86 + Math.abs(dy) / 260 - Math.abs(dx) / 500;
  const tx = Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, nx * 3 + dx * 0.18));
  const ty = Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, ny * 3 + dy * 0.18 + 1.5));
  const skew = nx * 5 + dx * 0.12;

  active.style.setProperty(
    "--ic-deform",
    `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) skewX(${skew.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`
  );
  active.style.setProperty("--btn-deform", `scale(${(1 + (sx - 1) * 0.25).toFixed(3)}, ${(1 + (sy - 1) * 0.25).toFixed(3)})`);
}

function onDown(e: PointerEvent) {
  const btn = (e.target as Element | null)?.closest?.("button");
  if (!(btn instanceof HTMLElement) || btn.matches(":disabled") || !btn.querySelector(".ic")) return;
  release();
  active = btn;
  rect = btn.getBoundingClientRect();
  startX = e.clientX;
  startY = e.clientY;
  btn.classList.add("squishing");
  apply(e);
}

function onMove(e: PointerEvent) {
  if (!active) return;
  pending = e;
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (pending) apply(pending);
    });
}

function release() {
  if (!active) return;
  const btn = active;
  active = null;
  pending = null;
  btn.classList.remove("squishing");
  btn.style.removeProperty("--ic-deform");
  btn.style.removeProperty("--btn-deform");
}

export function installSquish(): () => void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const opts = { capture: true, passive: true } as const;
  document.addEventListener("pointerdown", onDown, opts);
  document.addEventListener("pointermove", onMove, opts);
  document.addEventListener("pointerup", release, opts);
  document.addEventListener("pointercancel", release, opts);
  return () => {
    document.removeEventListener("pointerdown", onDown, opts);
    document.removeEventListener("pointermove", onMove, opts);
    document.removeEventListener("pointerup", release, opts);
    document.removeEventListener("pointercancel", release, opts);
  };
}
