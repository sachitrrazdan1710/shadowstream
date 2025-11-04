// Runs in PAGE context (not extension). Cannot use chrome.* here.
(function () {
  const cfg = (window.__ShadowStreamCfg || {});

  // ---- post stats back to the extension via window -> content script bridge
  function reportStats(payload) {
    try {
      window.postMessage({ __shadowstream: true, type: "stats", payload }, "*");
    } catch {}
  }

  async function head(url) {
    try {
      const r = await fetch(url, { method: "HEAD" });
      if (!r.ok) return null;
      return {
        length: parseInt(r.headers.get("content-length") || "0", 10),
        type: (r.headers.get("content-type") || "").toLowerCase()
      };
    } catch { return null; }
  }

  // ---- throughput tracking ----
  const speedSamples = [];
  function noteSpeed(bytes, ms) {
    if (ms > 0) speedSamples.push(bytes / (ms / 1000));
    if (speedSamples.length > 8) speedSamples.shift();
  }
  function avgSpeed() {
    if (!speedSamples.length) return 0;
    return speedSamples.reduce((a,b)=>a+b,0) / speedSamples.length;
  }

  async function fetchRange(url, start, end) {
    const t0 = performance.now();
    const r = await fetch(url, { headers: { Range: `bytes=${start}-${end-1}` } });
    if (!r.ok && r.status !== 206) throw new Error("Range fetch failed");
    const buf = new Uint8Array(await r.arrayBuffer());
    noteSpeed(buf.byteLength, performance.now() - t0);
    return buf;
  }

  // ---- auto-tune helpers ----
  function adaptiveChunkBytes() {
    if (!cfg.autoTune) return Math.max(64 * 1024, (cfg.chunkKB || 512) * 1024);
    const minB = (cfg.minChunkKB || 128) * 1024;
    const maxB = (cfg.maxChunkKB || 2048) * 1024;
    const targetMs = Math.max(120, Math.min(600, cfg.targetChunkMs || 250));
    const spd = avgSpeed(); // Bytes/s
    if (spd <= 0) return (cfg.chunkKB || 512) * 1024; // until we have data
    const est = spd * (targetMs / 1000);
    return Math.max(minB, Math.min(maxB, Math.round(est / 65536) * 65536)); // align to 64KB
  }

  function estimateBitrateBps(contentType) {
    if (/video\/mp4|avc|mp4/.test(contentType)) return 5_000_000;
    if (/webm/.test(contentType)) return 5_000_000;
    return 5_000_000;
  }

  function adaptivePrefetchBytes(info) {
    if (!cfg.autoTune) return Math.max(5, cfg.prefetchMB || 20) * 1024 * 1024;
    const bitrate = estimateBitrateBps(info?.type || "");
    const seconds = Math.max(20, Math.min(120, cfg.safetySeconds || 45));
    const jitter = 1.25;
    const bytes = (bitrate / 8) * seconds * jitter;
    return Math.max(10 * 1024 * 1024, Math.min(80 * 1024 * 1024, Math.floor(bytes)));
  }

  async function buildInitialBlob(url, total, info) {
    const parts = [];
    const prefetchBytes = adaptivePrefetchBytes(info);
    let fetched = 0;

    // initial report
    reportStats({
      avgKBps: 0,
      liveChunkKB: Math.round(((cfg.chunkKB || 512) * 1024) / 1024),
      livePrefetchMB: Math.round(prefetchBytes / (1024 * 1024))
    });

    while (fetched < Math.min(total, prefetchBytes)) {
      const chunkSize = adaptiveChunkBytes();
      const start = fetched;
      const end = Math.min(total, start + chunkSize);
      const chunk = await fetchRange(url, start, end);
      parts.push(chunk);
      fetched += chunk.byteLength;

      // update occasionally
      if (parts.length % 2 === 0) {
        reportStats({
          avgKBps: Math.round(avgSpeed() / 1024),
          liveChunkKB: Math.round(chunkSize / 1024),
          livePrefetchMB: Math.round(prefetchBytes / (1024 * 1024))
        });
      }
    }

    // final report
    reportStats({
      avgKBps: Math.round(avgSpeed() / 1024),
      liveChunkKB: Math.round(adaptiveChunkBytes() / 1024),
      livePrefetchMB: Math.round(prefetchBytes / (1024 * 1024))
    });

    return new Blob(parts, { type: "video/mp4" });
  }

  async function boostProgressive(video) {
    const src = video.currentSrc || video.src || (video.querySelector("source")?.src);
    if (!src || src.startsWith("blob:") || src.includes(".m3u8") || src.includes(".mpd")) return false;

    const info = await head(src);
    if (!info?.length) return false;

    try {
      const blob = await buildInitialBlob(src, info.length, info);
      const blobUrl = URL.createObjectURL(blob);
      const t = video.currentTime || 0;
      const wasPaused = video.paused;

      video.src = blobUrl;
      video.currentTime = t;
      if (!wasPaused) video.play().catch(()=>{});

      console.debug("[ShadowStream] Progressive prefetch applied", {
        avgKBps: Math.round(avgSpeed() / 1024),
        usedPrefetchMB: Math.round(blob.size / (1024*1024))
      });
      return true;
    } catch (e) {
      console.warn("[ShadowStream] Progressive prefetch failed", e);
      return false;
    }
  }

  async function boostHLS(video) {
    const src = video.currentSrc || video.src || (video.querySelector("source")?.src);
    if (!src || !src.includes(".m3u8") || cfg.hlsBoost === false) return false;

    if (typeof video.getMediaKeys === "function" && video.getMediaKeys()) return false; // DRM

    if (!window.Hls) {
      const s = document.createElement("script");
      s.src = chrome.runtime.getURL("vendor/hls.min.js");
      document.documentElement.appendChild(s);
      await new Promise((res, rej) => { s.onload = res; s.onerror = rej; });
    }

    if (window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({
        maxBufferLength: 90,
        maxBufferSize: 120 * 1024 * 1024,
        backBufferLength: 30,
        lowLatencyMode: true,
        fragLoadingMaxRetry: 4,
        fragLoadingRetryDelay: 200
      });
      hls.loadSource(src);
      hls.attachMedia(video);
      reportStats({ avgKBps: Math.round(avgSpeed()/1024), liveChunkKB: 0, livePrefetchMB: 0 });
      console.debug("[ShadowStream] HLS tuning enabled");
      return true;
    }
    return false;
  }

  // Expose to page
  window.ShadowStreamPrefetcher = {
    attach: async function (video) {
      try {
        const ok = await boostProgressive(video) || await boostHLS(video);
        if (!ok) console.debug("[ShadowStream] No boost (format/DRM/HEAD failure).");
      } catch (e) {
        console.warn("[ShadowStream] attach error", e);
      }
    }
  };
})();
