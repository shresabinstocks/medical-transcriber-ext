const statusEl = document.getElementById("status");
const btnEl = document.getElementById("btn");
const bridgeEl = document.getElementById("bridge");

// Show the configured bridge URL for this profile
chrome.storage.local.get(["bridgeUrl"], (cfg) => {
  bridgeEl.textContent = "Bridge: " + (cfg.bridgeUrl || "ws://localhost:8765/ingest");
});

function setStatus(msg, cls) {
  statusEl.textContent = msg;
  statusEl.className = cls || "";
}

btnEl.addEventListener("click", async () => {
  setStatus("Starting…");
  btnEl.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No active tab.");

    const resp = await chrome.tabs.sendMessage(tab.id, { action: "transcribe" });
    if (!resp) {
      setStatus("No response from page. Are you on a /dictations/{id} page?", "error");
    } else if (resp.ok === false) {
      setStatus("Error: " + resp.error, "error");
    } else if (resp.ok && typeof resp.text === "string") {
      setStatus(
        "Done.\n" + resp.text.length + " characters injected into the editor.\n" +
        "Review and click Save when ready.",
        "ok"
      );
    } else {
      setStatus("Unexpected response: " + JSON.stringify(resp), "error");
    }
  } catch (e) {
    setStatus("Error: " + (e?.message || e), "error");
  } finally {
    btnEl.disabled = false;
  }
});