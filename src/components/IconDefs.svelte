<script lang="ts">
  import { tones } from "../lib/icons";
</script>

<!-- Shared gradients for Icon. Kept rendered (not display:none) so Chromium can paint from them. -->
<svg class="defs" aria-hidden="true" focusable="false">
  <defs>
    {#each Object.entries(tones) as [name, t] (name)}
      <linearGradient id="ytv-{name}" x1="0" y1="0" x2="0.6" y2="1">
        <stop offset="0" stop-color={t.top} />
        <stop offset="1" stop-color={t.bottom} />
      </linearGradient>
    {/each}
    <linearGradient id="ytv-white" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#ffffff" />
      <stop offset="1" stop-color="#dfe7f5" />
    </linearGradient>
    <linearGradient id="ytv-orange" x1="0" y1="0" x2="0.5" y2="1">
      <stop offset="0" stop-color="#f6cd98" />
      <stop offset="1" stop-color="#de9a5c" />
    </linearGradient>
    <linearGradient id="ytv-gray" x1="0" y1="0" x2="0.5" y2="1">
      <stop offset="0" stop-color="#d8dfeb" />
      <stop offset="1" stop-color="#9eabc0" />
    </linearGradient>
    <linearGradient id="ytv-shine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.6" />
      <stop offset="0.5" stop-color="#fff" stop-opacity="0" />
    </linearGradient>
  </defs>
</svg>

<style>
  .defs {
    position: absolute;
    width: 0;
    height: 0;
    overflow: hidden;
  }
</style>
