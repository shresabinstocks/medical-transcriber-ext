# Medical Transcriber — Chrome Extension

Fetches audio for the current dictation from the authenticated Laravel PWA page,
sends it to the local ASR bridge (WebSocket), and injects the resulting
transcript into the editor.

**Does NOT save.** The transcriptionist reviews and saves — that save fires
the immutable audit in the Laravel app.

## Install (each PC)

1. Open `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select this folder
5. Pin the extension to the toolbar (puzzle-piece icon → pin)

## Use

1. Open a dictation page in the PWA: `https://<tunnel>/dictations/<id>`
2. Click the extension icon → **Transcribe this dictation**
3. The transcript appears in the editor's `#transcript_text`
4. Review, edit, and click the app's own **Save**

## Bridge URL

Default: `ws://localhost:8765/ingest`

To change (e.g., for a `wss://` production bridge or a different port), open
the extension's service-worker console (chrome://extensions → Service Worker
link) and run:

    chrome.storage.local.set({ bridgeUrl: "wss://your-prod-bridge/ingest" })

## What this does NOT do

- No POST/PATCH/PUT to Laravel
- No `input`/`change`/`submit` events dispatched
- No autosave trigger
- No silent save — human reviews and saves

## Requirements

- Local ASR bridge running on `ws://localhost:8765/ingest`
- Logged into the PWA (session cookie needed to fetch `/dictations/<id>/stream-audio`)
- Chrome ≥ 111 (MV3 service worker)"# medical-transcriber-ext" 
"# medical-transcriber-ext" 
"# medical-transcriber-ext" 
