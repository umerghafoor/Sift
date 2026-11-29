<script lang="ts">
  import { onMount } from "svelte";
  import * as api from "../lib/api";
  import type { IconName } from "../lib/icons";
  import { store } from "../lib/store.svelte";
  import type { Site, SiteStatus } from "../lib/types";
  import Icon from "./Icon.svelte";

  const sites: { id: Site; name: string; icon: IconName }[] = [
    { id: "youtube", name: "YouTube", icon: "youtube" },
    { id: "gpt", name: "ChatGPT", icon: "chat" },
    { id: "linkedin", name: "LinkedIn", icon: "linkedin" },
  ];

  let status = $state<Partial<Record<Site, SiteStatus | "checking" | "error">>>({});
  let open = $state<Partial<Record<Site, boolean>>>({});

  async function check(site: Site) {
    status[site] = "checking";
    try {
      status[site] = await api.siteStatus(site);
    } catch (e) {
      status[site] = "error";
      store.notify(String(e), true);
    }
  }

  async function openLogin(site: Site) {
    try {
      await api.showSite(site);
      open[site] = true;
    } catch (e) {
      store.notify(String(e), true);
    }
  }

  async function done(site: Site) {
    await api.hideSite(site);
    open[site] = false;
    await check(site);
  }

  function siteState(s: (typeof status)[Site]): "ok" | "bad" | "wait" {
    if (!s || s === "checking") return "wait";
    if (s === "error") return "bad";
    return s.loggedIn ? "ok" : "bad";
  }

  const visible = $derived(sites.filter((s) => s.id !== "gpt" || store.gptEnabled));

  onMount(() => {
    for (const s of visible) void check(s.id);
  });
</script>

<section class="conn">
  {#each visible as site (site.id)}
    {@const s = status[site.id]}
    {@const st = siteState(s)}
    <div class="card clay-grow" style="--grow-delay: {visible.indexOf(site) * 70}ms">
      <div class="site">
        <Icon name={site.icon} size={40} />
        <h2>{site.name}</h2>
        <span class="dot {st}" title={st === "ok" ? "Logged in" : st === "bad" ? "Not logged in" : "Checking"}>
          {#if st === "ok"}<Icon name="check" size={18} />{/if}
        </span>
      </div>
      <div class="buttons">
        {#if open[site.id]}
          <button class="primary" onclick={() => done(site.id)} title="Done" aria-label="Done">
            <Icon name="check" />
          </button>
        {:else}
          <button class="primary" onclick={() => openLogin(site.id)} title="Log in" aria-label="Log in">
            <Icon name="login" />
          </button>
        {/if}
        <button
          class:spin={s === "checking"}
          onclick={() => check(site.id)}
          disabled={s === "checking"}
          title="Check"
          aria-label="Check status"
        >
          <Icon name="sync" />
        </button>
      </div>
    </div>
  {/each}

  <p class="note">Unofficial automation. Use at your own risk.</p>
</section>

<style>
  .conn {
    height: 100%;
    overflow-y: auto;
    padding: 24px;
    max-width: 700px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    background: var(--surface-solid);
    border-radius: 34px;
    box-shadow: var(--clay);
    padding: 16px 16px 16px 22px;
  }
  .site {
    display: flex;
    align-items: center;
    gap: 14px;
    color: var(--accent);
  }
  .site h2 {
    color: var(--text);
    font-size: 22px;
  }
  .dot {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: #fff;
  }
  .dot.ok {
    background: var(--good);
  }
  .dot.bad {
    background: var(--danger);
  }
  .dot.wait {
    background: var(--surface-2);
  }
  .buttons {
    display: flex;
    gap: 10px;
  }
  .buttons button {
    display: grid;
    place-items: center;
    padding: 0 18px;
  }
  .spin :global(svg) {
    animation: spin 1s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .note {
    color: var(--muted);
    font-size: 14px;
    text-align: center;
    margin-top: 8px;
  }
</style>
