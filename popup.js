// MSCC Send v2.1 — Popup
let csvData = [], csvColumns = [], csvFileName = "";

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".tab").forEach(t => {
    t.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
      t.classList.add("active");
      document.querySelectorAll(".tab-content").forEach(x => x.classList.add("hidden"));
      document.getElementById(t.dataset.tab).classList.remove("hidden");
      if (t.dataset.tab === "stats") refreshStats();
      if (t.dataset.tab === "send") loadCampaignsForSend();
      if (t.dataset.tab === "campaigns") refreshCampaigns();
    });
  });

  // Config
  chrome.runtime.sendMessage({ action: "getSettings" }, s => {
    if (s) {
      document.getElementById("cfgDelay").value = s.delay || 80;
      document.getElementById("cfgStart").value = s.startTime || "08:00";
      document.getElementById("cfgEnd").value = s.endTime || "22:00";
    }
  });
  document.getElementById("btnSaveCfg").addEventListener("click", () => {
    chrome.runtime.sendMessage({ action: "saveSettings", settings: {
      delay: parseInt(document.getElementById("cfgDelay").value) || 80,
      startTime: document.getElementById("cfgStart").value,
      endTime: document.getElementById("cfgEnd").value,
    }}, () => alert("✅ Sauvegardé"));
  });

  // CSV
  const drop = document.getElementById("csvDrop"), input = document.getElementById("csvInput");
  drop.addEventListener("click", () => input.click());
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.style.borderColor = "#2563eb"; });
  drop.addEventListener("dragleave", () => { drop.style.borderColor = "#e2e8f0"; });
  drop.addEventListener("drop", e => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); });
  input.addEventListener("change", e => { if (e.target.files[0]) handleFile(e.target.files[0]); });

  // Queue
  document.getElementById("btnQueue").addEventListener("click", addToQueue);
  document.getElementById("btnStart").addEventListener("click", () => {
    const cid = document.getElementById("sendCampaign").value;
    chrome.runtime.sendMessage({ action: "startSending", campaignId: cid }, () => alert("▶️ Envoi démarré pour la campagne"));
  });
  document.getElementById("btnClear").addEventListener("click", () => {
    const cid = document.getElementById("sendCampaign").value;
    if (confirm("Vider la file ?")) chrome.runtime.sendMessage({ action: "clearQueue", campaignId: cid }, refreshStats);
  });

  // Campaign modal
  document.getElementById("btnAddCampaign").addEventListener("click", () => openModal());
  document.getElementById("btnCloseModal").addEventListener("click", closeModal);
  document.getElementById("btnSaveCampaign").addEventListener("click", saveCampaign);

  refreshStats();
  setInterval(refreshStats, 10000);
});

function handleFile(file) {
  if (!file || !file.name.endsWith(".csv")) return alert("Format CSV requis");
  csvFileName = file.name;
  const reader = new FileReader();
  reader.onload = (e) => {
    const lines = e.target.result.split("\n").filter(l => l.trim());
    if (lines.length < 2) return alert("CSV vide");
    csvColumns = lines[0].split(/[,;]/).map(c => c.trim().toLowerCase());
    csvData = lines.slice(1)
      .filter(l => l.trim() && l.includes("@"))
      .map(l => {
        const vals = l.split(/[,;]/).map(v => v.trim());
        const row = {};
        csvColumns.forEach((c, i) => row[c] = vals[i] || "");
        return row;
      })
      .filter(r => r.email && r.email.includes("@"));
    showCsvPreview();
  };
  reader.readAsText(file);
}

function showCsvPreview() {
  const info = document.getElementById("csvInfo"), preview = document.getElementById("csvPreview"), rows = document.getElementById("csvRows");
  info.innerHTML = "📄 <b>" + csvFileName + "</b> — " + csvData.length + " contacts — colonnes : <code>" + csvColumns.join(", ") + "</code>";
  info.classList.remove("hidden"); preview.classList.remove("hidden");
  const h = "<tr style='font-weight:600'>" + csvColumns.map(c => "<td style='padding:2px 6px;border-bottom:1px solid #e2e8f0'>" + c + "</td>").join("") + "</tr>";
  const b = csvData.slice(0, 5).map(r => "<tr>" + csvColumns.map(c => "<td style='padding:2px 6px;font-size:10px;max-width:100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'>" + (r[c]||"") + "</td>").join("") + "</tr>").join("");
  rows.innerHTML = h + b;
}

function clearCsv() {
  csvData = []; csvColumns = []; csvFileName = "";
  document.getElementById("csvInfo").classList.add("hidden");
  document.getElementById("csvPreview").classList.add("hidden");
  document.getElementById("csvInput").value = "";
}

function addToQueue() {
  const cid = document.getElementById("sendCampaign").value;
  const subject = document.getElementById("subject").value;
  const body = document.getElementById("body").value;
  if (!subject) return alert("Sujet requis");
  let recipients = [];
  if (csvData.length > 0) {
    recipients = csvData.filter(r => r.email && r.email.includes("@")).map(r => {
      let s = subject, b = body;
      csvColumns.forEach(c => { s = s.replace(new RegExp("{"+c+"}","gi"), r[c]||""); b = b.replace(new RegExp("{"+c+"}","gi"), r[c]||""); });
      return { id: Date.now()+"_"+Math.random().toString(36).substr(2,5), to: r.email, subject: s, body: b };
    });
  } else {
    const raw = prompt("Collez les adresses email :");
    if (!raw) return;
    recipients = raw.split(/[\n,;]+/).map(e => e.trim()).filter(e => e.includes("@")).map(to => ({ id: Date.now()+"_"+Math.random().toString(36).substr(2,5), to, subject, body }));
  }
  if (!recipients.length) return alert("Aucune adresse");
  chrome.runtime.sendMessage({ action: "addToQueue", campaignId: cid, emails: recipients }, res => {
    alert("✅ " + res.queued + " emails dans la file");
    clearCsv(); document.getElementById("subject").value = ""; refreshStats();
  });
}

function refreshStats() {
  chrome.runtime.sendMessage({ action: "getStats" }, s => {
    document.getElementById("stSent").textContent = s.sent || 0;
    document.getElementById("stOpens").textContent = s.opens || 0;
    document.getElementById("stClicks").textContent = s.clicks || 0;
  });
  chrome.runtime.sendMessage({ action: "getAllQueues" }, (d) => {
    if (!d || !d.queues) return;
    const container = document.getElementById("allQueues");
    if (!container) return;
    let html = "";
    const entries = Object.entries(d.queues);
    if (!entries.length || entries.every(([,q]) => !q.items || !q.items.length)) {
      container.innerHTML = '<p style="color:#94a3b8;font-size:11px">Aucune file active</p>';
      return;
    }
    entries.forEach(([cid, q]) => {
      if (!q.items || !q.items.length) return;
      html += '<div style="margin-bottom:8px;padding:8px;background:#f1f5f9;border-radius:6px">';
      html += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px"><b style="font-size:11px">'+cid+'</b>';
      html += '<span style="font-size:10px;color:'+(q.sending?'#16a34a':'#64748b')+'">'+(q.sending?'⏳ En cours':'⏸️ En pause')+' — '+q.items.length+' emails</span></div>';
      html += '<div style="display:flex;gap:4px">';
      if (!q.sending) html += '<button class="btn-success btn-sm start-q" data-cid="'+cid+'">▶️</button>';
      else html += '<button class="btn-outline btn-sm stop-q" data-cid="'+cid+'">⏹️</button>';
      html += '<button class="btn-danger btn-sm clear-q" data-cid="'+cid+'">🗑️</button></div></div>';
    });
    container.innerHTML = html;
    container.querySelectorAll(".start-q").forEach(b => b.addEventListener("click", () => {
      chrome.runtime.sendMessage({ action: "startSending", campaignId: b.dataset.cid }, refreshStats);
    }));
    container.querySelectorAll(".stop-q").forEach(b => b.addEventListener("click", () => {
      chrome.runtime.sendMessage({ action: "stopSending", campaignId: b.dataset.cid }, refreshStats);
    }));
    container.querySelectorAll(".clear-q").forEach(b => b.addEventListener("click", () => {
      if (confirm("Vider ?")) chrome.runtime.sendMessage({ action: "clearQueue", campaignId: b.dataset.cid }, refreshStats);
    }));
  });
}

function loadCampaignsForSend() {
  chrome.runtime.sendMessage({ action: "getCampaigns" }, (camps) => {
    const sel = document.getElementById("sendCampaign");
    sel.innerHTML = camps.map(c => '<option value="'+c.id+'">'+c.name+'</option>').join("");
  });
}

function refreshCampaigns() {
  chrome.runtime.sendMessage({ action: "getCampaigns" }, (camps) => {
    document.getElementById("campaignList").innerHTML = camps.map(c =>
      '<div class="campaign-item"><div><span class="name">'+c.name+'</span><br><span class="user">'+c.user+'</span></div><div style="display:flex;gap:4px"><button class="btn-outline btn-sm edit-camp" data-id="'+c.id+'">✏️</button><button class="btn-danger btn-sm del-camp" data-id="'+c.id+'">🗑️</button></div></div>'
    ).join("");
    document.querySelectorAll(".edit-camp").forEach(b => b.addEventListener("click", () => {
      chrome.runtime.sendMessage({ action: "getCampaigns" }, (all) => openModal(all.find(c => c.id === b.dataset.id)));
    }));
    document.querySelectorAll(".del-camp").forEach(b => b.addEventListener("click", () => {
      if (confirm("Supprimer ?")) chrome.runtime.sendMessage({ action: "deleteCampaign", id: b.dataset.id }, () => { refreshCampaigns(); loadCampaignsForSend(); });
    }));
  });
}

// Modal
function openModal(camp) {
  document.getElementById("modalOverlay").classList.remove("hidden");
  if (camp) {
    document.getElementById("modalTitle").textContent = "Modifier"; document.getElementById("modId").value = camp.id;
    document.getElementById("modName").value = camp.name; document.getElementById("modSmtp").value = camp.smtp;
    document.getElementById("modPort").value = camp.port; document.getElementById("modUser").value = camp.user;
    document.getElementById("modSender").value = camp.senderName;
  } else {
    document.getElementById("modalTitle").textContent = "Nouvelle campagne"; document.getElementById("modId").value = "";
    document.getElementById("modName").value = ""; document.getElementById("modSmtp").value = "smtp.stackmail.com";
    document.getElementById("modPort").value = "465"; document.getElementById("modUser").value = ""; document.getElementById("modSender").value = "Martin";
  }
}
function closeModal() { document.getElementById("modalOverlay").classList.add("hidden"); }
function saveCampaign() {
  const camp = {
    id: document.getElementById("modId").value || document.getElementById("modName").value.toLowerCase().replace(/\s+/g,"-"),
    name: document.getElementById("modName").value, smtp: document.getElementById("modSmtp").value,
    port: parseInt(document.getElementById("modPort").value)||465, user: document.getElementById("modUser").value,
    senderName: document.getElementById("modSender").value
  };
  if (!camp.name||!camp.user) return alert("Nom et email requis");
  chrome.runtime.sendMessage({ action: "saveCampaign", campaign: camp }, () => { closeModal(); refreshCampaigns(); loadCampaignsForSend(); });
}

chrome.runtime.onMessage.addListener(m => { if (m.action === "queuesUpdated") refreshStats(); });
