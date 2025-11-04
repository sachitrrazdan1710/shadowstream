# ShadowStream (Manifest V3)

Client-side buffering accelerator for **legal, non-DRM** streams:
- Preconnects to the video host to cut DNS/TLS delay.
- Prefetches the first N MB via parallel Range requests (bigger early buffer).
- Tunes HLS (.m3u8) with hls.js (larger buffer, low-latency).
- Micro-nudges on `stalled` events.

## Install (dev)
1. Put any placeholder PNGs into `icons/` as `icon16.png`, `icon48.png`, `icon128.png`.
2. Download `vendor/hls.min.js` from `https://github.com/video-dev/hls.js/releases`.
3. Chrome/Edge → `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the `shadowstream/` folder.
4. Open `test-pages/sample-video.html`, open DevTools Console, and press play.

## Notes
- Does **not** bypass DRM (EME). Won’t affect Netflix/Prime/etc.
- Works best for progressive MP4/WebM and non-DRM HLS.
- Limits: cannot beat hard server/CDN throttling or ISP routing constraints.
