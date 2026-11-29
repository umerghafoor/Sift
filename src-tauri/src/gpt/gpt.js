// Injected into the hidden chatgpt.com window. Types a prompt into the
// composer, waits for the answer to finish streaming, and returns its text.
(() => {
  if (window.top !== window || window.__ytvInstalled) return;
  window.__ytvInstalled = true;

  const invoke = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const waitFor = async (fn, ms, what) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
      await sleep(250);
    }
  };

  const composer = () => document.querySelector("#prompt-textarea");
  const assistantMessages = () => document.querySelectorAll('[data-message-author-role="assistant"]');
  const loggedIn = () => !!composer() && !document.querySelector('[data-testid="login-button"]');

  const report = (jobId, ok, data) => invoke("bridge_report", { jobId, ok, data });
  const progress = (jobId, message) => invoke("bridge_progress", { jobId, message }).catch(() => {});

  window.addEventListener("load", () => setTimeout(() => invoke("bridge_ready"), 1500));

  const setComposerText = (el, value) => {
    el.focus();
    if (el.tagName === "TEXTAREA") {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
      setter.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    document.execCommand("selectAll", false);
    document.execCommand("insertText", false, value);
  };

  const lastAnswerText = () => {
    const msgs = assistantMessages();
    if (!msgs.length) return "";
    const last = msgs[msgs.length - 1];
    const code = last.querySelector("pre code");
    return (code ? code.innerText : last.innerText) || "";
  };

  window.__ytvRun = async (jobId, p) => {
    try {
      if (p.kind === "status") {
        await waitFor(composer, 20000, "composer").catch(() => {});
        return report(jobId, true, {
          loggedIn: loggedIn(),
          detail: composer() ? "composer ready" : "composer not found (login or challenge page?)",
        });
      }

      const box = await waitFor(composer, 30000, "composer");
      const before = assistantMessages().length;
      setComposerText(box, p.prompt);
      await sleep(500);

      const send = await waitFor(
        () => document.querySelector('[data-testid="send-button"]:not([disabled])'),
        15000,
        "send button"
      );
      send.click();
      progress(jobId, "prompt sent");

      await waitFor(() => assistantMessages().length > before, 90000, "assistant reply");

      const deadline = Date.now() + (p.timeoutMs || 200000);
      let prev = "";
      let stable = 0;
      for (;;) {
        await sleep(1000);
        const generating = !!document.querySelector('[data-testid="stop-button"]');
        const now = lastAnswerText();
        if (!generating && now.length > 0 && now === prev) {
          if (++stable >= 2) break;
        } else {
          stable = 0;
        }
        prev = now;
        if (Date.now() > deadline) throw new Error("reply did not finish in time");
      }
      report(jobId, true, { text: prev });
    } catch (e) {
      report(jobId, false, String((e && e.message) || e));
    }
  };
})();
