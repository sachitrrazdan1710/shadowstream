function applyBadge(enabled) {
  chrome.action.setBadgeBackgroundColor({ color: "#444" });
  chrome.action.setBadgeText({ text: enabled ? "ON" : "OFF" });
}

chrome.runtime.onInstalled.addListener(() => {
  const defaults = {
    enabled: false,           // OFF by default
    // manual baseline (used until auto-tune has data)
    chunkKB: 512,
    prefetchMB: 20,
    hlsBoost: true,
    // AUTO-TUNE defaults
    autoTune: true,
    minChunkKB: 128,
    maxChunkKB: 2048,
    targetChunkMs: 250,       // aim ~0.25s per chunk
    safetySeconds: 45         // prefetch ≈ this many seconds
  };
  chrome.storage.local.set(defaults, () => applyBadge(defaults.enabled));
  console.log("[ShadowStream] Installed: defaults saved (OFF).");
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "getSettings") {
    chrome.storage.local.get(
      ["enabled","chunkKB","prefetchMB","hlsBoost","autoTune","minChunkKB","maxChunkKB","targetChunkMs","safetySeconds"],
      cfg => sendResponse(cfg)
    );
    return true;
  }
  if (msg.type === "setSettings") {
    chrome.storage.local.set(msg.payload, () => {
      if (Object.prototype.hasOwnProperty.call(msg.payload, "enabled")) {
        applyBadge(!!msg.payload.enabled);
      }
      sendResponse({ ok: true });
    });
    return true;
  }
});

chrome.storage.onChanged.addListener(changes => {
  if (changes.enabled) applyBadge(!!changes.enabled.newValue);
});
