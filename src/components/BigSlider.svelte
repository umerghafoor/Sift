<script lang="ts">
  interface Props {
    value?: number;
    oninput?: (v: number) => void;
    oncommit?: (v: number) => void;
    disabled?: boolean;
    /** Thickness of the touch target in px (height, or width when vertical). */
    height?: number;
    label?: string;
    vertical?: boolean;
    /** Minimal look: thin line + small dot (touch area stays large). */
    thin?: boolean;
  }
  let {
    value = 0,
    oninput,
    oncommit,
    disabled = false,
    height = 72,
    label = "",
    vertical = false,
    thin = false,
  }: Props = $props();

  let outer: HTMLDivElement;
  let inner: HTMLDivElement;
  let dragging = $state(false);
  let dragValue = $state(0);

  const shown = $derived(dragging ? dragValue : Math.min(1, Math.max(0, value)));
  const pct = $derived(`${shown * 100}%`);

  function fraction(e: PointerEvent): number {
    const r = inner.getBoundingClientRect();
    const f = vertical ? 1 - (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    return Math.min(1, Math.max(0, f));
  }

  function down(e: PointerEvent) {
    if (disabled) return;
    outer.setPointerCapture(e.pointerId);
    dragging = true;
    dragValue = fraction(e);
    oninput?.(dragValue);
  }

  function move(e: PointerEvent) {
    if (!dragging) return;
    dragValue = fraction(e);
    oninput?.(dragValue);
  }

  function up(e: PointerEvent) {
    if (!dragging) return;
    dragging = false;
    oncommit?.(fraction(e));
  }
</script>

<div
  class="slider"
  class:vertical
  class:thin
  class:disabled
  class:dragging
  bind:this={outer}
  style="--h: {height}px"
  role="slider"
  aria-label={label}
  aria-orientation={vertical ? "vertical" : "horizontal"}
  aria-valuemin="0"
  aria-valuemax="100"
  aria-valuenow={Math.round(shown * 100)}
  tabindex="0"
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
>
  <div class="inner" bind:this={inner}>
    <div class="rail">
      <div class="fill" style={vertical ? `height: ${pct}` : `width: ${pct}`}></div>
    </div>
    <div class="thumb" style={vertical ? `top: calc(100% - ${pct})` : `left: ${pct}`}></div>
  </div>
</div>

<style>
  .slider {
    height: var(--h);
    display: flex;
    align-items: center;
    touch-action: none;
    cursor: pointer;
    padding: 0 calc(var(--h) * 0.35);
    flex: 1;
    min-width: 0;
  }
  .slider.vertical {
    height: auto;
    width: var(--h);
    min-height: 0;
    padding: calc(var(--h) * 0.35) 0;
    justify-content: center;
    flex-direction: column;
  }
  .inner {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .rail {
    position: relative;
    width: 100%;
    height: calc(var(--h) / 3);
    border-radius: 999px;
    background: var(--slider-rail, var(--surface));
    overflow: hidden;
  }
  .vertical .rail {
    width: calc(var(--h) / 3);
    height: 100%;
  }
  .fill {
    height: 100%;
    background: var(--slider-fill, var(--accent));
  }
  .vertical .fill {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    background: var(--slider-fill, var(--accent));
  }
  .thumb {
    position: absolute;
    top: 50%;
    width: calc(var(--h) * 0.62);
    height: calc(var(--h) * 0.62);
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: #fff;
    outline: 3px solid var(--slider-fill, var(--accent));
    transition: width 0.1s, height 0.1s;
    pointer-events: none;
  }
  .vertical .thumb {
    left: 50%;
  }
  .slider.dragging .thumb {
    width: calc(var(--h) * 0.78);
    height: calc(var(--h) * 0.78);
  }
  .thin .rail {
    height: 6px;
  }
  .thin .thumb {
    width: 18px;
    height: 18px;
    background: var(--slider-fill, var(--accent));
    outline: 4px solid #fff;
  }
  .thin.dragging .thumb {
    width: 26px;
    height: 26px;
  }
  .slider.disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
