// Svelte action: call `fire` after the pointer is held still for a moment.
// Moving (scrolling) cancels it. A right-click fires it too. The click that
// follows a long press is swallowed so the card does not also open.

const HOLD_MS = 450;
const SLOP = 10;

export function longpress(node: HTMLElement, fire: () => void) {
  let cb = fire;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let x = 0;
  let y = 0;
  let fired = false;

  const cancel = () => clearTimeout(timer);

  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    fired = false;
    x = e.clientX;
    y = e.clientY;
    cancel();
    timer = setTimeout(() => {
      fired = true;
      cb();
    }, HOLD_MS);
  }

  function move(e: PointerEvent) {
    if (Math.abs(e.clientX - x) > SLOP || Math.abs(e.clientY - y) > SLOP) cancel();
  }

  function click(e: MouseEvent) {
    if (!fired) return;
    fired = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  function menu(e: MouseEvent) {
    e.preventDefault();
    if (fired) return; // touch long-press also raises contextmenu
    cancel();
    fired = (e as PointerEvent).pointerType === "touch";
    cb();
  }

  node.addEventListener("pointerdown", down);
  node.addEventListener("pointermove", move);
  node.addEventListener("pointerup", cancel);
  node.addEventListener("pointercancel", cancel);
  node.addEventListener("pointerleave", cancel);
  node.addEventListener("click", click, true);
  node.addEventListener("contextmenu", menu);

  return {
    update(next: () => void) {
      cb = next;
    },
    destroy() {
      cancel();
      node.removeEventListener("pointerdown", down);
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", cancel);
      node.removeEventListener("pointercancel", cancel);
      node.removeEventListener("pointerleave", cancel);
      node.removeEventListener("click", click, true);
      node.removeEventListener("contextmenu", menu);
    },
  };
}
