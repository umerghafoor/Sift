<script lang="ts">
  import { icons, type IconName } from "../lib/icons";

  let { name, size = 32 }: { name: IconName; size?: number } = $props();

  const def = $derived(icons[name]);
  const tone = $derived(
    "tone" in def && def.tone === "red" ? "--ic-body: url(#ytv-red); --ic-edge: #a51e2a" : undefined
  );
</script>

<svg class="ic" viewBox="0 0 24 24" width={size} height={size} style={tone} aria-hidden="true">
  {#if "under" in def}{@html def.under}{/if}
  <path class="e" d={def.body} transform="translate(0 1.2)" />
  <path class="b" d={def.body} />
  <path class="h" d={def.body} />
  {@html def.extra}
</svg>

<style>
  .ic {
    display: block;
    flex: none;
    overflow: visible;
  }
  .e,
  .b {
    stroke-width: 1.6;
    stroke-linejoin: round;
  }
  .e {
    fill: var(--ic-edge, #1846b5);
    stroke: var(--ic-edge, #1846b5);
  }
  .b {
    fill: var(--ic-body, url(#ytv-blue));
    stroke: var(--ic-body, url(#ytv-blue));
  }
  .h {
    fill: url(#ytv-shine);
  }
  .ic :global(.s) {
    fill: var(--ic-sym, url(#ytv-white));
  }
  .ic :global(.a) {
    fill: url(#ytv-orange);
  }
  .ic :global(.gl) {
    fill: rgba(255, 255, 255, 0.55);
    stroke: rgba(255, 255, 255, 0.95);
    stroke-width: 0.8;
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
    stroke: var(--ic-sym-solid, #fff);
  }
  .ic :global(.as) {
    stroke: #ff9a2e;
  }
  .ic :global(.gs) {
    stroke: #2fc25a;
  }
  .ic :global(.rs) {
    stroke: #ee3a45;
    stroke-width: 2.4;
  }
  .ic :global(.t) {
    fill: var(--ic-sym-solid, #fff);
    font: 800 7px "Segoe UI", system-ui, sans-serif;
    text-anchor: middle;
  }
</style>
