<script lang="ts">
  import { icons, type IconName } from "../lib/icons";

  let { name, size = 32 }: { name: IconName; size?: number } = $props();

  const def = $derived(icons[name]);
</script>

<svg class="ic" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
  {#if "under" in def}{@html def.under}{/if}
  <path class="b" d={def.body} />
  {@html def.extra}
</svg>

<style>
  /* Flat icons: one solid body color, white symbols, bright-blue accents. */
  .ic {
    display: block;
    flex: none;
    overflow: visible;
  }
  .b {
    fill: var(--ic-body);
    stroke: var(--ic-body);
    stroke-width: 1.6;
    stroke-linejoin: round;
  }
  .ic :global(.s) {
    fill: var(--ic-sym);
  }
  .ic :global(.a) {
    fill: var(--ic-accent);
  }
  .ic :global(.gl) {
    fill: var(--ic-accent);
    opacity: 0.55;
  }
  .ic :global(.sl),
  .ic :global(.as),
  .ic :global(.gs),
  .ic :global(.rs) {
    fill: none;
    stroke-width: 2.1;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .ic :global(.sl) {
    stroke: var(--ic-sym-solid);
  }
  .ic :global(.as),
  .ic :global(.gs) {
    stroke: var(--ic-accent);
  }
  .ic :global(.rs) {
    stroke: var(--danger);
    stroke-width: 2.4;
  }
  .ic :global(.t) {
    fill: var(--ic-sym-solid);
    font: 800 7px "Segoe UI", system-ui, sans-serif;
    text-anchor: middle;
  }
</style>
