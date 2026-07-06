// MSCC Send v3 — Popup (Senders + Campaigns)
let csvData = [], csvColumns = [], csvFileName = "";

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => switchTab(t.dataset.tab)));
  document.getElementById("btnSaveCfg").addEventListener("click", saveConfig);
  loadConfig();

  // CSV
  const drop = document.getElementById("csvDrop"), inp = document.getElementById("csvInput");
  drop.addEventListener("click", () => inp.click());
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.style.borderColor = "#1a73e8"; });
  drop.addEventListener("dragleave", () => drop.style.borderColor = "#dadce0");
  drop.addEventListener("drop", e => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); });
  inp.addEventListener("change", e => { if (e.target.files[0]) handleFile(e.target.files[0]); });

  document.getElementById("btnQueue").addEventListener("click", addToQueue);
  document.getElementById("btnStart").addEventListener("click", () => {
    chrome.runtime.sendMessage({ action: "startSending", campaignId: document.getElementById("sendCampaign").value }, () => refreshAll());
  });
  document.getElementById("btnClear").addEventListener("click", () => {
    if (confirm("Vider la file ?")) chrome.runtime.sendMessage({ action: "clearQueue", campaignId: document.getElementById("sendCampaign").value }, refreshAll);
  });
  document.getElementById("btnAddCampaign").addEventListener("click", () => openCampaignModal());
  document.getElementById("btnAddSender").addEventListener("click", () => openSenderModal());
  document.getElementById("btnModalClose").addEventListener("click", closeModal);
  document.getElementById("btnModalSave").addEventListener("click", saveModal);

  switchTab("stats");
  setInterval(refreshAll, 15000);
});

function switchTab(tabName) {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === tabName));
  document.querySelectorAll(".tab-content").forEach(c => c.classList.toggle("hidden", c.id !== tabName));
  if (tabName === "stats") refreshAll();
  if (tabName === "send") loadCampaignsForSend();
  if (tabName === "campaigns") refreshCampaigns();
  if (tabName === "senders") refreshSenders();
}

// === CSV ===
function handleFile(file) {
  if (!file || !file.name.endsWith(".csv")) return alert("Format CSV requis (.csv)");
  csvFileName = file.name;
  const r = new FileReader();
  r.onload = e => {
    const lines = e.target.result.split("\n").filter(l => l.trim());
    if (lines.length < 2) return alert("CSV vide");
    csvColumns = lines[0].split(/[,;\t]/).map(c => c.trim().toLowerCase());
    csvData = lines.slice(1).filter(l => l.trim() && l.includes("@")).map(l => {
      const vals = l.split(/[,;\t]/).map(v => v.trim());
      const row = {};
      csvColumns.forEach((c,i) => row[c] = vals[i] || "");
      return row;
    }).filter(r => r.email && r.email.includes("@"));
    showCsvPreview();
  };
  r.readAsText(file);
}

function showCsvPreview() {
  const info = document.getElementById("csvInfo"), prev = document.getElementById("csvPreview"), rows = document.getElementById("csvRows");
  info.innerHTML = "📄 <b>" + csvFileName + "</b> · " + csvData.length + " contacts · " + csvColumns.join(", ");
  info.classList.remove("hidden"); prev.classList.remove("hidden");
  rows.innerHTML = "<tr style='font-weight:500;color:#5f6368'>"+csvColumns.map(c=>"<td style='padding:3px 8px;border-bottom:1px solid #e8eaed'>"+c+"</td>").join("")+"</tr>"+
    csvData.slice(0,5).map(r=>"<tr>"+csvColumns.map(c=>"<td style='padding:3px 8px;font-size:11px;max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'>"+(r[c]||"")+"</td>").join("")+"</tr>").join("");
}

function clearCsv() { csvData=[]; csvColumns=[]; csvFileName=""; document.getElementById("csvInfo").classList.add("hidden"); document.getElementById("csvPreview").classList.add("hidden"); document.getElementById("csvInput").value=""; }

function addToQueue() {
  const cid = document.getElementById("sendCampaign").value;
  const subject = document.getElementById("subject").value;
  const body = document.getElementById("editorBody").innerHTML;
  if (!cid) return alert("Sélectionnez une campagne");
  if (!subject) return alert("Objet requis");
  let recipients = [];
  if (csvData.length) {
    recipients = csvData.map(r => {
      let s=subject, b=body;
      csvColumns.forEach(c => { s=s.replace(new RegExp("{"+c+"}","gi"),r[c]||""); b=b.replace(new RegExp("{"+c+"}","gi"),r[c]||""); });
      return { id: Date.now()+"_"+Math.random().toString(36).substr(2,5), to:r.email, subject:s, body:b };
    });
  } else {
    const raw = prompt("Adresses email (une par ligne) :"); if (!raw) return;
    recipients = raw.split(/[\n,;]+/).map(e=>e.trim()).filter(e=>e.includes("@")).map(to=>({ id:Date.now()+"_"+Math.random().toString(36).substr(2,5), to, subject, body }));
  }
  if (!recipients.length) return alert("Aucune adresse valide");
  chrome.runtime.sendMessage({ action:"addToQueue", campaignId:cid, emails:recipients }, res => {
    alert("✅ "+res.queued+" emails dans la file");
    clearCsv(); refreshAll();
  });
}

// === Campaigns ===
function loadCampaignsForSend() {
  chrome.runtime.sendMessage({ action:"getCampaigns" }, camps => {
    const sel = document.getElementById("sendCampaign");
    sel.innerHTML = camps.length ? camps.map(c => '<option value="'+c.id+'">'+c.name+'</option>').join("") : '<option value="">— Aucune campagne —</option>';
    if (camps.length) onCampaignSelect();
  });
}

function onCampaignSelect() {
  chrome.runtime.sendMessage({ action:"getCampaigns" }, camps => {
    const c = camps.find(x => x.id === document.getElementById("sendCampaign").value);
    if (c) { document.getElementById("subject").value = c.subject || ""; document.getElementById("editorBody").innerHTML = c.body || ""; }
  });
}

function refreshCampaigns() {
  chrome.runtime.sendMessage({ action:"getCampaigns" }, camps => {
    const div = document.getElementById("campaignList");
    div.innerHTML = camps.map(c => {
      const stats = c.stats || {};
      return '<div class="camp-card" data-id="'+c.id+'">'+
        '<div style="display:flex;justify-content:space-between;align-items:flex-start">'+
        '<div><div class="camp-name">'+c.name+'</div><div class="camp-meta">Expéditeur : '+(c.senderId||"?" )+'</div>'+
        '<div class="camp-stats"><span>📤 '+stats.sent+'</span><span>👁 '+stats.opens+'</span><span>🔗 '+stats.clicks+'</span></div></div>'+
        '<div style="display:flex;gap:4px"><button class="btn-outline btn-sm edit-camp" data-id="'+c.id+'">✏️</button><button class="btn-danger btn-sm del-camp" data-id="'+c.id+'">🗑</button></div></div></div>';
    }).join("");
    div.querySelectorAll(".camp-card").forEach(card => card.addEventListener("click", e => {
      if (e.target.tagName === "BUTTON") return;
      openCampaignModal(camps.find(c => c.id === card.dataset.id));
    }));
    div.querySelectorAll(".edit-camp").forEach(b => b.addEventListener("click", e => {
      e.stopPropagation();
      chrome.runtime.sendMessage({ action:"getCampaigns" }, all => openCampaignModal(all.find(c => c.id === b.dataset.id)));
    }));
    div.querySelectorAll(".del-camp").forEach(b => b.addEventListener("click", e => {
      e.stopPropagation();
      if (confirm("Supprimer cette campagne ?")) chrome.runtime.sendMessage({ action:"deleteCampaign", id:b.dataset.id }, refreshCampaigns);
    }));
  });
}

// === Senders ===
function refreshSenders() {
  chrome.runtime.sendMessage({ action:"getSenders" }, senders => {
    document.getElementById("senderList").innerHTML = senders.map(s =>
      '<div class="item-row"><div><div class="item-name">'+s.name+'</div><div class="item-sub">'+s.user+' · '+s.smtp+':'+s.port+'</div></div><div style="display:flex;gap:4px"><button class="btn-outline btn-sm edit-snd" data-id="'+s.id+'">✏️</button><button class="btn-danger btn-sm del-snd" data-id="'+s.id+'">🗑</button></div></div>'
    ).join("");
    document.querySelectorAll(".edit-snd").forEach(b => b.addEventListener("click", () => {
      chrome.runtime.sendMessage({ action:"getSenders" }, all => openSenderModal(all.find(s => s.id === b.dataset.id)));
    }));
    document.querySelectorAll(".del-snd").forEach(b => b.addEventListener("click", () => {
      if (confirm("Supprimer ?")) chrome.runtime.sendMessage({ action:"deleteSender", id:b.dataset.id }, refreshSenders);
    }));
  });
}

// === Modal ===
function openCampaignModal(camp) {
  document.getElementById("modalOverlay").classList.remove("hidden");
  document.getElementById("modalTitle").textContent = camp ? "Modifier la campagne" : "Nouvelle campagne";
  chrome.runtime.sendMessage({ action:"getSenders" }, senders => {
    const sOptions = senders.map(s => '<option value="'+s.id+'"'+(camp&&camp.senderId===s.id?' selected':'')+'>'+s.name+' ('+s.user+')</option>').join("");
    document.getElementById("modalFields").innerHTML =
      '<input id="modCampId" type="hidden" value="'+(camp?camp.id:"")+'">'+
      '<label>Nom</label><input id="modCampName" value="'+(camp?camp.name:"")+'" placeholder="Ex: Relance Janvier">'+
      '<label>Expéditeur</label><select id="modCampSender">'+sOptions+'</select>'+
      '<label>Objet par défaut</label><input id="modCampSubject" value="'+(camp?camp.subject:"")+'" placeholder="Bonjour {prenom}">'+
      '<label>Message par défaut</label>'+
      '<div class="editor-toolbar" style="margin-top:0">'+
      '<button onclick="execCmdModal(\'bold\')" title="Gras"><b>B</b></button>'+
      '<button onclick="execCmdModal(\'italic\')" title="Italique"><i>I</i></button>'+
      '<button onclick="execCmdModal(\'insertUnorderedList\')" title="Liste">•</button>'+
      '</div>'+
      '<div id="modCampBodyEditor" class="editor-body" contenteditable="true" placeholder="Message par défaut..." style="min-height:80px">'+(camp?camp.body:"")+'</div>';
    document.getElementById("btnModalSave").onclick = () => {
      const c = {
        id: document.getElementById("modCampId").value || "camp_"+Date.now(),
        name: document.getElementById("modCampName").value,
        senderId: document.getElementById("modCampSender").value,
        subject: document.getElementById("modCampSubject").value,
        body: document.getElementById("modCampBodyEditor").innerHTML,
        stats: camp ? camp.stats : { sent:0, opens:0, clicks:0 },
        createdAt: camp ? camp.createdAt : Date.now()
      };
      if (!c.name) return alert("Nom requis");
      chrome.runtime.sendMessage({ action:"saveCampaign", campaign:c }, () => { closeModal(); refreshCampaigns(); loadCampaignsForSend(); });
    };
  });
}

function openSenderModal(snd) {
  document.getElementById("modalOverlay").classList.remove("hidden");
  document.getElementById("modalTitle").textContent = snd ? "Modifier l'expéditeur" : "Nouvel expéditeur";
  document.getElementById("modalFields").innerHTML =
    '<input id="modSndId" type="hidden" value="'+(snd?snd.id:"")+'">'+
    '<label>Nom</label><input id="modSndName" value="'+(snd?snd.name:"")+'" placeholder="Ex: Mon Projet">'+
    '<label>Serveur SMTP</label><input id="modSndSmtp" value="'+(snd?snd.smtp:"smtp.stackmail.com")+'">'+
    '<label>Port</label><input id="modSndPort" type="number" value="'+(snd?snd.port:465)+'">'+
    '<label>Email</label><input id="modSndUser" value="'+(snd?snd.user:"")+'" placeholder="moi@exemple.com">'+
    '<label>Nom affiché</label><input id="modSndSender" value="'+(snd?snd.senderName:"Martin")+'">';
  document.getElementById("btnModalSave").onclick = () => {
    const s = {
      id: document.getElementById("modSndId").value || document.getElementById("modSndName").value.toLowerCase().replace(/\s+/g,"-"),
      name: document.getElementById("modSndName").value,
      smtp: document.getElementById("modSndSmtp").value,
      port: parseInt(document.getElementById("modSndPort").value)||465,
      user: document.getElementById("modSndUser").value,
      senderName: document.getElementById("modSndSender").value
    };
    if (!s.name||!s.user) return alert("Nom et email requis");
    chrome.runtime.sendMessage({ action:"saveSender", sender:s }, () => { closeModal(); refreshSenders(); });
  };
}

function closeModal() { document.getElementById("modalOverlay").classList.add("hidden"); }
function saveModal() { document.getElementById("btnModalSave").onclick(); }

// === Stats & Queue ===
function refreshAll() {
  const total = { sent:0, opens:0, clicks:0 };
  chrome.runtime.sendMessage({ action:"getCampaigns" }, camps => {
    camps.forEach(c => { total.sent += c.stats.sent||0; total.opens += c.stats.opens||0; total.clicks += c.stats.clicks||0; });
    document.getElementById("stSent").textContent = total.sent;
    document.getElementById("stOpens").textContent = total.opens;
    document.getElementById("stClicks").textContent = total.clicks;
    // Show per-campaign stats
    document.getElementById("campaignStatsList").innerHTML = camps.filter(c => (c.stats.sent||0) > 0).map(c =>
      '<div class="camp-card"><div class="camp-name">'+c.name+'</div><div class="camp-stats"><span>📤 '+(c.stats.sent||0)+'</span><span>👁 '+(c.stats.opens||0)+'</span><span>🔗 '+(c.stats.clicks||0)+'</span></div></div>'
    ).join("");
  });
  chrome.runtime.sendMessage({ action:"getAllQueues" }, d => {
    if (!d||!d.queues) return;
    const panel = document.getElementById("queuePanel"), container = document.getElementById("allQueues");
    const entries = Object.entries(d.queues).filter(([,q]) => q.items && q.items.length);
    if (!entries.length) { panel.classList.add("hidden"); return; }
    panel.classList.remove("hidden");
    container.innerHTML = entries.map(([cid,q]) =>
      '<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f1f3f4;font-size:12px">'+
      '<span>'+cid+' · '+q.items.length+' emails</span>'+
      '<span class="queue-badge '+(q.sending?'q-running':'q-paused')+'">'+(q.sending?'En cours':'En pause')+'</span>'+
      (q.sending?'<button class="btn-outline btn-sm stop-q" data-cid="'+cid+'">⏹</button>':'<button class="btn-success btn-sm start-q" data-cid="'+cid+'">▶</button>')+
      '</div>'
    ).join("");
    container.querySelectorAll(".start-q").forEach(b => b.addEventListener("click", () => chrome.runtime.sendMessage({ action:"startSending", campaignId:b.dataset.cid }, refreshAll)));
    container.querySelectorAll(".stop-q").forEach(b => b.addEventListener("click", () => chrome.runtime.sendMessage({ action:"stopSending", campaignId:b.dataset.cid }, refreshAll)));
  });
}

// === Rich text editor helpers ===
function execCmd(cmd) { document.execCommand(cmd, false, null); document.getElementById("editorBody").focus(); }
function insertLink() {
  const url = prompt("URL du lien :", "https://");
  if (url) document.execCommand("createLink", false, url);
}
// Global for HTML onclick
window.execCmd = execCmd;
window.insertLink = insertLink;

// Modal editor helper
function execCmdModal(cmd) { document.execCommand(cmd, false, null); }
window.execCmdModal = execCmdModal;

// === Config ===
function loadConfig() {
  chrome.runtime.sendMessage({ action:"getSettings" }, s => {
    if (s) { document.getElementById("cfgDelay").value = s.delay||80; document.getElementById("cfgStart").value = s.startTime||"08:00"; document.getElementById("cfgEnd").value = s.endTime||"22:00"; }
  });
}
function saveConfig() {
  chrome.runtime.sendMessage({ action:"saveSettings", settings: {
    delay: parseInt(document.getElementById("cfgDelay").value)||80,
    startTime: document.getElementById("cfgStart").value,
    endTime: document.getElementById("cfgEnd").value
  }}, () => alert("✅ Paramètres enregistrés"));
}

chrome.runtime.onMessage.addListener(m => { if (m.action === "queuesUpdated") refreshAll(); });
