// Side panel: given the ticker the content script found, ask the LOCAL core
// what this is, how it fits the portfolio, and what to learn. No page data is
// read here and no orders are ever touched.
const CORE = "http://127.0.0.1:8787";
const statusEl = document.getElementById("status");
const contentEl = document.getElementById("content");

// Escape anything we interpolate into innerHTML (defense-in-depth; the core is
// local and the symbol is already character-restricted, but never trust a
// string blindly).
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

async function render(symbol) {
  if (!symbol) {
    statusEl.textContent = "No ticker detected on this page.";
    contentEl.innerHTML = "";
    return;
  }
  statusEl.innerHTML = `Ticker: <span class="sym">${esc(symbol)}</span>`;
  try {
    const r = await fetch(`${CORE}/ticker/${encodeURIComponent(symbol)}/context`);
    if (!r.ok) throw new Error(r.status);
    const ctx = await r.json();
    contentEl.innerHTML = `
      <div class="card">
        <div class="label">What this is</div>
        <div>${esc(ctx.what_this_is)}</div>
      </div>
      <div class="card">
        <div class="label">How it fits your portfolio</div>
        <div>${esc(ctx.fit)}</div>
      </div>
      <div class="card">
        <div class="label">What to learn here</div>
        <div>${(ctx.learn || []).map((c) =>
          `• ${esc(c.title)}`).join("<br>") || "—"}</div>
      </div>`;
  } catch (e) {
    contentEl.innerHTML =
      `<div class="card muted">Couldn't reach the local core on :8787. ` +
      `Start it with <code>python -m app.main</code>. (${e})</div>`;
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "MM_TICKER_UPDATE") render(msg.symbol);
});

// Ask the background for the last ticker when the panel opens.
chrome.runtime.sendMessage({ type: "MM_GET_TICKER" }, (resp) => {
  if (resp) render(resp.symbol);
});
