const $ = id => document.getElementById(id);

chrome.runtime.sendMessage({type:"getSettings"}, cfg => {
  $("enabled").checked   = !!cfg.enabled;
  $("chunkKB").value     = cfg.chunkKB ?? 512;
  $("prefetchMB").value  = cfg.prefetchMB ?? 20;
  $("hlsBoost").checked  = cfg.hlsBoost !== false;
});

$("save").addEventListener("click", () => {
  const payload = {
    enabled: $("enabled").checked,
    chunkKB: parseInt($("chunkKB").value || "512", 10),
    prefetchMB: parseInt($("prefetchMB").value || "20", 10),
    hlsBoost: $("hlsBoost").checked
  };
  chrome.runtime.sendMessage({ type:"setSettings", payload }, () => alert("Saved!"));
});
