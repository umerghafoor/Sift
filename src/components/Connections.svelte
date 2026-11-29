<script lang="ts">
  import * as api from "../lib/api";
  import { store } from "../lib/store.svelte";
  import type { Site, SiteStatus } from "../lib/types";

  const sites: { id: Site; name: string; why: string }[] = [
    { id: "youtube", name: "YouTube", why: "Your home feed is read from your logged-in YouTube session." },
    { id: "gpt", name: "ChatGPT", why: "Videos are judged by sending them to your ChatGPT account (no API key)." },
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

  function label(s: (typeof status)[Site]): string {
    if (!s) return "Not checked";
    if (s === "checking") return "Checking...";
    if (s === "error") return "Check failed";
    return s.loggedIn ? "Logged in" : "Not logged in";
  }
</script>

<section class="conn">
  <h1>Connections</h1>
  <p class="hint">
    The app browses YouTube and ChatGPT in hidden windows that keep your login. Log in once here. Sessions are stored
    locally on this PC.
  </p>

  {#each sites as site (site.id)}
    {@const s = status[site.id]}
    <div class="card">
      <div class="top">
        <div>
          <h2>{site.name}</h2>
          <div class="why">{site.why}</div>
        </div>
        <div
          class="badge"
          class:ok={typeof s === "object" && s.loggedIn}
          class:bad={s === "error" || (typeof s === "object" && !s.loggedIn)}
        >
          {label(s)}
        </div>
      </div>
      {#if typeof s === "object" && !s.loggedIn}<div class="detail">{s.detail}</div>{/if}
      <div class="buttons">
        {#if open[site.id]}
          <button class="primary" onclick={() => done(site.id)}>Done, hide window</button>
        {:else}
          <button class="primary" onclick={() => openLogin(site.id)}>Open {site.name} window</button>
        {/if}
        <button onclick={() => check(site.id)} disabled={s === "checking"}>Check status</button>
      </div>
    </div>
  {/each}

  <div class="note">
    Automating these sites goes against their terms of service. Use at your own risk, preferably with an account you
    can afford to lose. Google may refuse sign-in inside an embedded window. If that happens, the feed stays
    generic (not personal).
  </div>
</section>

<style>
  .conn {
    height: 100%;
    overflow-y: auto;
    padding: 20px 24px 120px;
    max-width: 900px;
    margin: 0 auto;
  }
  .hint {
    color: var(--muted);
    margin: 8px 0 20px;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 20px;
    margin-bottom: 16px;
  }
  .top {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    align-items: flex-start;
  }
  .why {
    color: var(--muted);
    font-size: 16px;
    margin-top: 4px;
  }
  .badge {
    flex: none;
    padding: 6px 16px;
    border-radius: 999px;
    background: var(--surface-2);
    font-size: 15px;
    font-weight: 600;
  }
  .badge.ok {
    background: var(--good);
    color: #04210f;
  }
  .badge.bad {
    background: var(--accent);
  }
  .detail {
    color: var(--warn);
    font-size: 14px;
    margin-top: 10px;
    word-break: break-all;
  }
  .buttons {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    margin-top: 16px;
  }
  .note {
    color: var(--muted);
    font-size: 15px;
    line-height: 1.45;
    margin-top: 24px;
  }
</style>
