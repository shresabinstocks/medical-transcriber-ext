// Runs in the PWA tab. Has the authenticated session (cookies sent automatically).
// Fetches the audio, hands it to the service worker, injects the transcript.
// Does NOT save. Does NOT dispatch input/change/submit events.

const TEXTAREA_SELECTOR = '#transcript_text, textarea[name="transcript_text"]';

function getDictationId() {
  const m = window.location.pathname.match(/\/dictations\/(\d+)/);
  return m ? m[1] : null;
}

function getTextarea() {
  return document.querySelector(TEXTAREA_SELECTOR);
}

function injectText(text) {
  const el = getTextarea();
  if (!el) return { ok: false, error: "Editor textarea not found on this page." };
  el.value = text;
  // Intentionally NO 'input' / 'change' events — the transcriptionist saves.
  try { el.focus(); el.setSelectionRange(text.length, text.length); } catch (_) {}
  return { ok: true };
}

// Convert ArrayBuffer -> base64 string.
// chrome.runtime.sendMessage uses JSON serialization, which drops/empties
// ArrayBuffer, so we must ship a string. Base64 survives intact.
function bufToBase64(buf) {
  const bytes = new Uint8Array(buf);
  const chunk = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.action !== "transcribe") return;

  (async () => {
    try {
      const dictationId = getDictationId();
      if (!dictationId) {
        return sendResponse({
          ok: false,
          error: "Not on a /dictations/{id} page. Open a dictation first.",
        });
      }
      if (!getTextarea()) {
        return sendResponse({
          ok: false,
          error: "Editor textarea (#transcript_text) not found.",
        });
      }

      // 1) Fetch the audio IN THE PAGE — session cookie is sent automatically.
      const audioUrl = `/dictations/${dictationId}/stream-audio`;
      const audioResp = await fetch(audioUrl, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!audioResp.ok) {
        return sendResponse({
          ok: false,
          error: `Audio fetch failed: ${audioResp.status} ${audioResp.statusText}`,
        });
      }

      // Guard: fetch follows redirects, so a 302->login becomes 200 HTML.
      // Verify it's actually audio before sending bytes to the bridge.
      const ct = (audioResp.headers.get("content-type") || "").toLowerCase();
      if (!ct.startsWith("audio/")) {
        return sendResponse({
          ok: false,
          error: `Got "${ct || "no content-type"}" instead of audio. ` +
                 `Session may have expired — refresh the page and log in again.`,
        });
      }

      const audioBuf = await audioResp.arrayBuffer();
      if (!audioBuf || audioBuf.byteLength < 1000) {
        return sendResponse({
          ok: false,
          error: `Audio too small (${audioBuf?.byteLength || 0} bytes) — dictation may be empty.`,
        });
      }

      const audioBase64 = bufToBase64(audioBuf);

      // 2) Hand off to the service worker (bypasses page CSP for the WebSocket).
      chrome.runtime.sendMessage(
        {
          action: "bridge-transcribe",
          dictationId,
          audioBase64,
        },
        (bridgeResp) => {
          if (chrome.runtime.lastError) {
            return sendResponse({
              ok: false,
              error: "Worker error: " + chrome.runtime.lastError.message,
            });
          }
          if (!bridgeResp) {
            return sendResponse({ ok: false, error: "No response from service worker." });
          }
          if (bridgeResp.ok === false) {
            return sendResponse({
              ok: false,
              error: bridgeResp.error || "Bridge returned an error.",
            });
          }
          const text = (bridgeResp.text || "").trim();
          if (!text) {
            return sendResponse({
              ok: false,
              error: "Bridge returned an empty transcript.",
            });
          }

          // 3) Inject into the editor. No save, no events.
          const inj = injectText(text);
          if (!inj.ok) return sendResponse(inj);

          sendResponse({ ok: true, text });
        }
      );

      return true;
    } catch (e) {
      sendResponse({ ok: false, error: String(e?.message || e) });
    }
  })();

  return true; // async response
});