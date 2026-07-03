// MSCC Send — Popup
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".tab").forEach(t => {
    t.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
      t.classList.add("active");
      document.querySelectorAll("#dash,#send,#cfg").forEach(x => x.classList.add("hidden"));
      document.getElementById(t.dataset.tab).classList.remove("hidden");
      if (t.dataset.tab === "dash") refresh();
    });
  });
  chrome.runtime.sendMessage({ action: "getSettings" }, s => {
    if (s) {
      document.getElementById("cfgDelay").value = s.delay || 80;
      document.getElementById("cfgStart").value = s.startTime || "08:00";
      document.getElementById("cfgEnd").value = s.endTime || "22:00";
      document.getElementById("cfgCampaign").value = s.campaign || "vendirect";
      document.getElementById("cfgSender").value = s.senderName || "Martin";
    }
  });
  document.getElementById("btnSaveCfg").addEventListener("click", () => {
    chrome.runtime.sendMessage({ action: "saveSettings", settings: {
      delay: parseInt(document.getElementById("cfgDelay").value) || 80,
      startTime: document.getElementById("cfgStart").value,
      endTime: document.getElementById("cfgEnd").value,
      campaign: document.getElementById("cfgCampaign").value,
      senderName: document.getElementById("cfgSender").value
    }}, () => alert("✅ Sauvegardé"));
  });
  document.getElementById("btnQueue").addEventListener("click", () => {
    const raw = document.getElementById("recipients").value;
    const subject = document.getElementById("subject").value;
    const body = document.getElementById("body").value;
    if (!raw || !subject) return alert("Destinataires et sujet requis");
    const emails = raw.split(/[\n,;]+/).map(e => e.trim()).filter(e => e.includes("@"));
    if (!emails.length) return alert("Aucune adresse valide");
    chrome.runtime.sendMessage({ action: "addToQueue", emails: emails.map(to => ({
      id: Date.now()+"_"+Math.random().toString(36).substr(2,5), to, subject, body, status: "pending"
    })) }, res => { alert("✅ "+res.queued+" emails en file"); document.getElementById("recipients").value=""; document.getElementById("subject").value=""; refresh(); });
  });
  document.getElementById("btnStart").addEventListener("click", () => {
    chrome.runtime.sendMessage({ action: "startSending" }, () => alert("▶️ Envoi démarré"));
  });
  document.getElementById("btnClear").addEventListener("click", () => {
    if (confirm("Vider la file ?")) chrome.runtime.sendMessage({ action: "clearQueue" }, refresh);
  });
  refresh();
});

function refresh() {
  chrome.runtime.sendMessage({ action: "getStats" }, s => {
    document.getElementById("stSent").textContent = s.sent || 0;
    document.getElementById("stOpens").textContent = s.opens || 0;
    document.getElementById("stClicks").textContent = s.clicks || 0;
  });
  chrome.runtime.sendMessage({ action: "getQueue" }, d => {
    const p = document.getElementById("qPreview"), items = document.getElementById("qItems");
    if (!d || !d.queue.length) { p.classList.add("hidden"); return; }
    p.classList.remove("hidden");
    document.getElementById("qCount").textContent = d.queue.length;
    items.innerHTML = d.queue.slice(0, 5).map(e => {
      const b = e.status === "sent" ? "badge-ok" : e.status === "sending" ? "badge-wait" : "badge-wait";
      const l = e.status === "sent" ? "✓" : e.status === "sending" ? "..." : "⏳";
      return '<div class="q-item"><span>'+e.to.substring(0,28)+'</span><span class="badge '+b+'">'+l+'</span></div>';
    }).join("");
    if (d.queue.length > 5) items.innerHTML += '<p style="font-size:9px;color:#64748b">+ '+(d.queue.length-5)+' autres</p>';
    if (d.sending) items.innerHTML += '<p style="font-size:9px;color:#f59e0b">⏳ Envoi en cours...</p>';
  });
}
chrome.runtime.onMessage.addListener(m => { if (m.action === "queueUpdated") refresh(); });
