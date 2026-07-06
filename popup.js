// MSCC Send — Popup Launcher
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("btnOpen").addEventListener("click", () => {
    chrome.windows.create({ url: "full.html", type: "popup", width: 1000, height: 800 });
  });
  refresh();
  setInterval(refresh, 10000);
});

function refresh() {
  chrome.runtime.sendMessage({ action: "getCampaigns" }, camps => {
    const t = { sent: 0, opens: 0, clicks: 0 };
    (camps || []).forEach(c => { t.sent += c.stats.sent || 0; t.opens += c.stats.opens || 0; t.clicks += c.stats.clicks || 0; });
    document.getElementById("stSent").textContent = t.sent;
    document.getElementById("stOpens").textContent = t.opens;
    document.getElementById("stClicks").textContent = t.clicks;
  });
  chrome.runtime.sendMessage({ action: "getAllQueues" }, d => {
    const entries = d && d.queues ? Object.entries(d.queues).filter(([, q]) => q.items && q.items.length) : [];
    document.getElementById("queueInfo").textContent = entries.length
      ? entries.map(([cid, q]) => cid + " : " + q.items.length + " en attente").join(" · ")
      : "";
  });
}
