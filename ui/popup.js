function getSettings() {
  return new Promise(res => chrome.runtime.sendMessage({ type: "getSettings" }, res));
}
function setSettings(payload) {
  return new Promise(res => chrome.runtime.sendMessage({ type: "setSettings", payload }, res));
}
function reloadActiveTab() {
  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    if (tabs && tabs[0] && tabs[0].id) chrome.tabs.reload(tabs[0].id);
  });
}

const knob = document.getElementById("knob");
const state = document.getElementById("state");
const hint  = document.getElementById("hint");
const chunkKBVal = document.getElementById("chunkKBVal");
const prefetchMBVal = document.getElementById("prefetchMBVal");
const hlsVal = document.getElementById("hlsVal");
const autoPill = document.getElementById("autoPill");

// LIVE
const liveChunkEl = document.getElementById("liveChunkKB");
const livePrefetchEl = document.getElementById("livePrefetchMB");
const avgKBpsEl = document.getElementById("avgKBps");

function render(cfg) {
  const on = !!cfg.enabled;
  knob.classList.toggle("on", on);
  knob.setAttribute("aria-pressed", String(on));
  state.textContent = on ? "ON" : "OFF";
  hint.textContent = on ? "ShadowStream is enabled. Click to turn OFF." : "ShadowStream is disabled. Click to turn ON.";
  chunkKBVal.textContent = cfg.chunkKB ?? 512;
  prefetchMBVal.textContent = cfg.prefetchMB ?? 20;
  hlsVal.textContent = (cfg.hlsBoost !== false) ? "ON" : "OFF";
  autoPill.style.display = (cfg.autoTune ? "inline-block" : "none");
}

function flipEnabled(cur) {
  const next = !cur.enabled;
  return setSettings({ enabled: next }).then(() => next);
}

getSettings().then(cfg => {
  render(cfg);

  // seed LIVE stats from last run
  chrome.storage.local.get(["runtimeStats"], ({ runtimeStats }) => {
    if (runtimeStats) {
      liveChunkEl.textContent = runtimeStats.liveChunkKB ?? "—";
      livePrefetchEl.textContent = runtimeStats.livePrefetchMB ?? "—";
      avgKBpsEl.textContent = runtimeStats.avgKBps ?? "—";
    }
  });

  // live updates from content script
  chrome.storage.onChanged.addListener(changes => {
    if (changes.runtimeStats && changes.runtimeStats.newValue) {
      const s = changes.runtimeStats.newValue;
      liveChunkEl.textContent = s.liveChunkKB ?? "—";
      livePrefetchEl.textContent = s.livePrefetchMB ?? "—";
      avgKBpsEl.textContent = s.avgKBps ?? "—";
    }
  });

  function handleToggle() {
    getSettings().then(cur => {
      flipEnabled(cur).then(() => {
        getSettings().then(newCfg => {
          render(newCfg);
          reloadActiveTab();
        });
      });
    });
  }

  knob.addEventListener("click", handleToggle);
  knob.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleToggle(); }
  });
});
