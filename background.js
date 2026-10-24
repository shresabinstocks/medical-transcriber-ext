// Service worker — NOT subject to the page's CSP.
// Opens the WebSocket to the local ASR bridge, streams audio bytes, awaits DONE.

const DEFAULT_BRIDGE_URL = "ws://localhost:8765/ingest";

async function getBridgeUrl() {
  const cfg = await chrome.storage.local.get(["bridgeUrl"]);
  return cfg.bridgeUrl || DEFAULT_BRIDGE_URL;
}

function wsSendJson(ws, obj) {
  ws.send(JSON.stringify(obj));
}

// base64 -> Uint8Array (binary). Bridge needs real bytes, not a string.
function base64ToUint8(b64) {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bridgeTranscribe({ dictationId, audioBase64 }) {
  return new Promise(async (resolve) => {
    let settled = false;
    const settle = (v) => {
      if (settled) return;
      settled = true;
      try { ws.close(); } catch (_) {}
      resolve(v);
    };

    if (!audioBase64) {
      return settle({ ok: false, error: "No audio data received from content script." });
    }

    let bytes;
    try {
      bytes = base64ToUint8(audioBase64);
    } catch (e) {
      return settle({ ok: false, error: "base64 decode failed: " + e.message });
    }
    if (bytes.length < 1000) {
      return settle({ ok: false, error: `Decoded audio too small (${bytes.length} bytes).` });
    }

    const url = await getBridgeUrl();
    let ws;
    try {
      ws = new WebSocket(url);
    } catch (e) {
      return resolve({ ok: false, error: "WebSocket ctor failed: " + e.message });
    }
    ws.binaryType = "arraybuffer";

    const timeoutMs = 15 * 60 * 1000;
    const timer = setTimeout(() => settle({
      ok: false,
      error: "Timed out waiting for bridge (15 min).",
    }), timeoutMs);

    ws.onopen = () => {
      try {
        // send url with .mp3 so bridge's sniff_ext() picks the right extension
        wsSendJson(ws, { type: "START", dictationId, url: "stream-audio.mp3" });
        ws.send(bytes.buffer);                           // real binary frame
        wsSendJson(ws, { type: "INGEST", dictationId, url: "stream-audio.mp3" });
      } catch (e) {
        clearTimeout(timer);
        settle({ ok: false, error: "Send failed: " + e.message });
      }
    };

    ws.onmessage = (evt) => {
      let frame;
      try { frame = JSON.parse(evt.data); } catch { return; }
      switch (frame.type) {
        case "STARTED":
        case "PROGRESS":
        case "PHASE":
        case "STATUS":
          try { chrome.runtime.sendMessage({ action: "bridge-progress", frame }); } catch (_) {}
          break;
        case "DONE":
          clearTimeout(timer);
          settle({ ok: true, text: frame.text || "" });
          break;
        case "ERROR":
          clearTimeout(timer);
          settle({ ok: false, error: frame.error || "Bridge error" });
          break;
        default:
          break;
      }
    };

    ws.onerror = () => {
      clearTimeout(timer);
      settle({
        ok: false,
        error:
          "WebSocket error to " + url +
          ". Is the bridge running? Check: docker logs pioneer_asr_bridge",
      });
    };

    ws.onclose = (evt) => {
      clearTimeout(timer);
      if (!settled) {
        settle({
          ok: false,
          error: "WebSocket closed before DONE (code " + evt.code + ").",
        });
      }
    };
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.action === "bridge-transcribe") {
    bridgeTranscribe(msg).then(sendResponse);
    return true; // async
  }
  if (msg?.action === "set-bridge-url") {
    chrome.storage.local.set({ bridgeUrl: msg.url }).then(() =>
      sendResponse({ ok: true })
    );
    return true;
  }
});