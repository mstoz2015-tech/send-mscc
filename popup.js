// MSCC Send v2 — Popup
let csvData = [];
let csvColumns = [];
let csvFileName = "";

document.addEventListener("DOMContentLoaded", () => {
  // Tabs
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
      activeCampaign: document.getElementById("sendCampaign").value
    }}, () => alert("✅ Sauvegardé"));
  });

  // CSV upload
  const drop = document.getElementById("csvDrop");
  const input = document.getElementById("csvInput");
  drop.addEventListener("click", () => input.click());
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.style.borderColor = "#2563eb"; });
  drop.addEventListener("dragleave", () => { drop.style.borderColor = "#e2e8f0"; });
  drop.addEventListener("drop", e => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); });
  input.addEventListener("change", e => { if (e.target.files[0]) handleFile(e.target.files[0]); });

  // Queue buttons
  document.getElementById("btnQueue").addEventListener("click", addToQueue);
  document.getElementById("btnStart").addEventListener("click", () => {
    chrome.runtime.sendMessage({ action: "startSending" }, () => alert("▶️ Envoi démarré"));
  });
  document.getElementById("btnClear").addEventListener("click", () => {
    if (confirm("Vider la file ?")) chrome.runtime.sendMessage({ action: "clearQueue" }, refreshStats);
  });

  // Campaign modal
  document.getElementById("btnAddCampaign").addEventListener("click", () => openModal());
  document.getElementById("btnCloseModal").addEventListener("click", closeModal);
  document.getElementById("btnSaveCampaign").addEventListener("click", saveCampaign);

  refreshStats();
});

function handleFile(file) {
  if (!file || !file.name.endsWith(".csv")) return alert("Format CSV requis");
  csvFileName = file.name;
  const reader = new FileReader();
  reader.onload = (e) => {
    const lines = e.target.result.split("\n").filter(l => l.trim());
    if (lines.length < 2) return alert("CSV vide");
    csvColumns = lines[0].split(/[,;]/).map(c => c.trim().toLowerCase());
    csvData = lines.slice(1).map(l => {
      const vals = l.split(/[,;]/).map(v => v.trim());
      const row = {};
      csvColumns.forEach((c, i) => row[c] = vals[i] || "");
      return row;
    });
    showCsvPreview();
  };
  reader.readAsText(file);
}

function showCsvPreview() {
  const info = document.getElementById("csvInfo");
  const preview = document.getElementById("csvPreview");
  const rows = document.getElementById("csvRows");

  info.innerHTML = "📄 <b>" + csvFileName + "</b> — " + csvData.length + " contacts — colonnes : <code>" + csvColumns.join(", ") + "</code>";
  info.classList.remove("hidden");
  preview.classList.remove("hidden");

  // Show first 5 rows preview
  const headerHtml = "<tr style='font-weight:600'>" + csvColumns.map(c => "<td style='padding:2px 6px;border-bottom:1px solid #e2e8f0'>" + c + "</td>").join("") + "</tr>";
  const bodyHtml = csvData.slice(0, 5).map(r =>
    "<tr>" + csvColumns.map(c => "<td style='padding:2px 6px;font-size:10px;max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'>" + (r[c] || "") + "</td>").join("") + "</tr>"
  ).join("");
  rows.innerHTML = headerHtml + bodyHtml;
}

function clearCsv() {
  csvData = []; csvColumns = []; csvFileName = "";
  document.getElementById("csvInfo").classList.add("hidden");
  document.getElementById("csvPreview").classList.add("hidden");
  document.getElementById("csvInput").value = "";
}

function addToQueue() {
  const campaign = document.getElementById("sendCampaign").value;
  const subject = document.getElementById("subject").value;
  const body = document.getElementById("body").value;
  if (!subject) return alert("Sujet requis");

  let recipients = [];
  if (csvData.length > 0) {
    recipients = csvData.filter(r => r.email && r.email.includes("@")).map(r => {
      let s = subject, b = body;
      csvColumns.forEach(c => { s = s.replace(new RegExp("{"+c+"}","gi"), r[c] || ""); b = b.replace(new RegExp("{"+c+"}","gi"), r[c] || ""); });
      return { id: Date.now()+"_"+Math.random().toString(36).substr(2,5), to: r.email, subject: s, body: b, status: "pending" };
    });
  } else {
    const raw = prompt("Collez les adresses email (une par ligne) :");
    if (!raw) return;
    recipients = raw.split(/[\n,;]+/).map(e => e.trim()).filter(e => e.includes("@")).map(to => ({
      id: Date.now()+"_"+Math.random().toString(36).substr(2,5), to, subject, body, status: "pending"
    }));
  }

  if (!recipients.length) return alert("Aucune adresse valide");
  chrome.runtime.sendMessage({ action: "addToQueue", emails: recipients }, res => {
    alert("✅ " + res.queued + " emails ajoutés");
    clearCsv();
    document.getElementById("subject").value = "";
    refreshStats();
  });
}

function refreshStats() {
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
      const b = e.status === "sent" ? "badge-open" : e.status === "sending" ? "badge-click" : "badge-nope";
      return '<div style="font-size:10px;display:flex;justify-content:space-between;padding:3px 0"><span>'+e.to.substring(0,30)+'</span><span class="badge '+b+'">'+(e.status==="sent"?"✓":e.status==="sending"?"...":"⏳")+'</span></div>';
    }).join("");
  });

  // Load recent recipients with status from stored data
  chrome.storage.local.get(["recentRecipients"], (d) => {
    const list = d.recentRecipients || [];
    const div = document.getElementById("recipientList");
    if (!list.length) { div.innerHTML = '<p style="color:#94a3b8;font-size:11px">Aucun envoi récent</p>'; return; }
    div.innerHTML = list.slice(0, 20).map(r => {
      const openBadge = r.opened ? '<span class="badge badge-open">👁 Ouvert</span>' : '<span class="badge badge-nope">—</span>';
      const clickBadge = r.clicked ? '<span class="badge badge-click">🔗 Clic</span>' : '';
      return '<div class="recipient-row"><span class="email" title="'+r.email+'">'+r.email+'</span><span class="status">'+openBadge+clickBadge+'</span></div>';
    }).join("");
  });
}

function loadCampaignsForSend() {
  chrome.runtime.sendMessage({ action: "getCampaigns" }, (campaigns) => {
    const sel = document.getElementById("sendCampaign");
    chrome.runtime.sendMessage({ action: "getSettings" }, (s) => {
      sel.innerHTML = campaigns.map(c => '<option value="'+c.id+'"'+(s&&s.activeCampaign===c.id?' selected':'')+'>'+c.name+' ('+c.user+')</option>').join("");
    });
  });
}

function refreshCampaigns() {
  chrome.runtime.sendMessage({ action: "getCampaigns" }, (campaigns) => {
    const div = document.getElementById("campaignList");
    div.innerHTML = campaigns.map(c =>
      '<div class="campaign-item"><div><span class="name">'+c.name+'</span><br><span class="user">'+c.user+'</span></div><div style="display:flex;gap:4px"><button class="btn-outline btn-sm edit-camp" data-id="'+c.id+'">✏️</button><button class="btn-danger btn-sm del-camp" data-id="'+c.id+'">🗑️</button></div></div>'
    ).join("");
    document.querySelectorAll(".edit-camp").forEach(b => b.addEventListener("click", () => {
      chrome.runtime.sendMessage({ action: "getCampaigns" }, (camps) => {
        openModal(camps.find(c => c.id === b.dataset.id));
      });
    }));
    document.querySelectorAll(".del-camp").forEach(b => b.addEventListener("click", () => {
      if (confirm("Supprimer cette campagne ?")) {
        chrome.runtime.sendMessage({ action: "deleteCampaign", id: b.dataset.id }, refreshCampaigns);
      }
    }));
  });
}

function openModal(campaign) {
  document.getElementById("modalOverlay").classList.remove("hidden");
  if (campaign) {
    document.getElementById("modalTitle").textContent = "Modifier campagne";
    document.getElementById("modId").value = campaign.id;
    document.getElementById("modId").classList.remove("hidden");
    document.getElementById("modName").value = campaign.name;
    document.getElementById("modSmtp").value = campaign.smtp;
    document.getElementById("modPort").value = campaign.port;
    document.getElementById("modUser").value = campaign.user;
    document.getElementById("modSender").value = campaign.senderName;
  } else {
    document.getElementById("modalTitle").textContent = "Nouvelle campagne";
    document.getElementById("modId").value = "";
    document.getElementById("modId").classList.remove("hidden");
    document.getElementById("modName").value = "";
    document.getElementById("modSmtp").value = "smtp.stackmail.com";
    document.getElementById("modPort").value = "465";
    document.getElementById("modUser").value = "";
    document.getElementById("modSender").value = "Martin";
  }
}

function closeModal() { document.getElementById("modalOverlay").classList.add("hidden"); }

function saveCampaign() {
  const id = document.getElementById("modId").value || document.getElementById("modName").value.toLowerCase().replace(/\s+/g,"-");
  const campaign = {
    id, name: document.getElementById("modName").value,
    smtp: document.getElementById("modSmtp").value,
    port: parseInt(document.getElementById("modPort").value) || 465,
    user: document.getElementById("modUser").value,
    senderName: document.getElementById("modSender").value
  };
  if (!campaign.name || !campaign.user) return alert("Nom et email requis");
  chrome.runtime.sendMessage({ action: "saveCampaign", campaign }, () => {
    closeModal(); refreshCampaigns(); loadCampaignsForSend();
  });
}

chrome.runtime.onMessage.addListener(m => { if (m.action === "queueUpdated") refreshStats(); });
