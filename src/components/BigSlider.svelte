<script lang="ts">
  interface Props {
    value?: number;
    oninput?: (v: number) => void;
    oncommit?: (v: number) => void;
    disabled?: boolean;
    height?: number;
    label?: string;
  }
  let { value = 0, oninput, oncommit, disabled = false, height = 72, label = "" }: Props = $props();

  let outer: HTMLDivElement;
  let inner: HTMLDivElement;
  let dragging = $state(false);
  let dragValue = $state(0);

  const shown = $derived(dragging ? dragValue : Math.min(1, Math.max(0, value)));

  function fraction(e: PointerEvent): number {
    const r = inner.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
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
  class:disabled
  class:dragging
  bind:this={outer}
  style="--h: {height}px"
  role="slider"
  aria-label={label}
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
      <div class="fill" style="width: {shown * 100}%"></div>
    </div>
    <div class="thumb" style="left: {shown * 100}%"></div>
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
  .inner {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
  }
  .rail {
    width: 100%;
    height: calc(var(--h) / 3);
    border-radius: 999px;
    background: var(--surface);
    box-shadow: var(--clay-in);
    overflow: hidden;
  }
  .fill {
    height: 100%;
    background: linear-gradient(90deg, var(--accent-2), var(--accent));
  }
  .thumb {
    position: absolute;
    top: 50%;
    width: calc(var(--h) * 0.62);
    height: calc(var(--h) * 0.62);
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: var(--surface);
    box-shadow: inset 0 3px 4px #fff, inset 0 -5px 9px rgba(55, 70, 100, 0.2);
    outline: 3px solid var(--accent);
    transition: width 0.1s, height 0.1s;
    pointer-events: none;
  }
  .slider.dragging .thumb {
    width: calc(var(--h) * 0.78);
    height: calc(var(--h) * 0.78);
  }
  .slider.disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
