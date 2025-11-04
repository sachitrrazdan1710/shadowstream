(async function () {
  // 1) Get settings from extension
  const cfg = await new Promise(res => chrome.runtime.sendMessage({ type: "getSettings" }, res));
  const enabled = !!cfg?.enabled;
  if (!enabled) return;

  // 2) Bridge: listen to page -> extension runtime stats messages
  //    (prefetcher.js will postMessage from the page context)
  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.__shadowstream !== true) return;
    if (data.type === "stats" && data.payload) {
      chrome.storage.local.set({ runtimeStats: data.payload });
    }
  });

  // 3) Helper to add small inline script to set window.__ShadowStreamCfg
  function injectPageConfig(obj) {
    const s = document.createElement("script");
    s.type = "text/javascript";
    s.textContent = `window.__ShadowStreamCfg = ${JSON.stringify(obj)};`;
    (document.documentElement || document.head).appendChild(s);
    s.remove();
  }

  // 4) Preconnect helper
  function preconnect(url) {
    try {
      const u = new URL(url);
      const head = document.head || document.documentElement;
      ["preconnect", "dns-prefetch"].forEach(rel => {
        const link = document.createElement("link");
        link.rel = rel;
        link.href = `${u.protocol}//${u.hostname}`;
        head.appendChild(link);
      });
    } catch {}
  }

  // 5) Attach prefetcher to each new video
  function attach(video) {
    if (video.dataset.shadowstream) return;
    video.dataset.shadowstream = "1";

    const src = video.currentSrc || video.src || (video.querySelector("source")?.src) || "";
    if (src) preconnect(src);

    // provide config to the page
    injectPageConfig(cfg);

    // inject the page-side prefetcher
    const s = document.createElement("script");
    s.src = chrome.runtime.getURL("content/prefetcher.js");
    s.onload = () => s.remove();
    (document.documentElement || document.head).appendChild(s);

    // micro-stall nudge
    let last = 0;
    video.addEventListener("timeupdate", () => last = video.currentTime);
    video.addEventListener("stalled", () => {
      try { if (video.readyState < 3) video.currentTime = Math.max(0, last - 0.05); } catch {}
    });
  }

  function scan() {
    document.querySelectorAll("video").forEach(attach);
  }

  // run + observe
  scan();
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
})();
