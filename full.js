// MSCC Send — Full page app (shared by popup launcher and full.html)
let csvData = [], csvColumns = [], csvFileName = "";

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => switchTab(t.dataset.tab)));
  document.getElementById("btnSaveCfg").addEventListener("click", saveConfig); loadConfig();
  const drop = document.getElementById("csvDrop"), inp = document.getElementById("csvInput");
  if (drop) { drop.addEventListener("click", () => inp.click()); drop.addEventListener("dragover", e => { e.preventDefault(); }); drop.addEventListener("drop", e => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); }); }
  if (inp) inp.addEventListener("change", e => { if (e.target.files[0]) handleFile(e.target.files[0]); });
  const btnQueue = document.getElementById("btnQueue"), btnStart = document.getElementById("btnStart"), btnClear = document.getElementById("btnClear");
  if (btnQueue) btnQueue.addEventListener("click", addToQueue);
  if (btnStart) btnStart.addEventListener("click", () => {
    const cid = document.getElementById("sendCampaign").value;
    chrome.runtime.sendMessage({ action:"startSending", campaignId:cid }, () => {
      alert("✅ Envoi démarré !\n\nLes emails seront envoyés automatiquement avec le délai configuré.\n\nSurveillez l'onglet Stats pour suivre la progression.");
      refreshAll();
    });
  });
  if (btnClear) btnClear.addEventListener("click", () => { if(confirm("Vider ?")) chrome.runtime.sendMessage({ action:"clearQueue", campaignId:document.getElementById("sendCampaign").value }, refreshAll); });
  document.getElementById("btnAddCampaign").addEventListener("click", () => openCampaignModal());
  document.getElementById("btnAddSender").addEventListener("click", () => openSenderModal());
  document.getElementById("btnModalClose").addEventListener("click", closeModal);
  document.getElementById("btnModalSave").addEventListener("click", saveModal);
  switchTab("stats"); setInterval(refreshAll, 10000);
});

function switchTab(n) {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === n));
  document.querySelectorAll(".content").forEach(c => c.classList.toggle("hidden", c.id !== n));
  if (n==="stats") refreshAll(); if (n==="send") loadCampaignsForSend(); if (n==="campaigns") refreshCampaigns(); if (n==="senders") refreshSenders();
}

// CSV
function handleFile(file) {
  if (!file||!file.name.endsWith(".csv")) return alert("CSV requis");
  csvFileName=file.name; const r=new FileReader();
  r.onload=e=>{
    const lines=e.target.result.split("\n").filter(l=>l.trim());
    if(lines.length<2) return alert("CSV vide");
    csvColumns=lines[0].split(/[,;\t]/).map(c=>c.trim().toLowerCase());
    csvData=lines.slice(1).filter(l=>l.trim()&&l.includes("@")).map(l=>{const v=l.split(/[,;\t]/).map(x=>x.trim());const row={};csvColumns.forEach((c,i)=>row[c]=v[i]||"");return row;}).filter(r=>r.email&&r.email.includes("@"));
    showCsvPreview();
  }; r.readAsText(file);
}
function showCsvPreview() {
  const info=document.getElementById("csvInfo"),prev=document.getElementById("csvPreview"),rows=document.getElementById("csvRows");
  info.innerHTML="📄 <b>"+csvFileName+"</b> · "+csvData.length+" contacts · "+csvColumns.join(", "); info.classList.remove("hidden"); prev.classList.remove("hidden");
  rows.innerHTML="<tr style='font-weight:600;color:#5f6368'>"+csvColumns.map(c=>"<td>"+c+"</td>").join("")+"</tr>"+csvData.slice(0,5).map(r=>"<tr>"+csvColumns.map(c=>"<td>"+(r[c]||"")+"</td>").join("")+"</tr>").join("");
}
function clearCsv(){csvData=[];csvColumns=[];csvFileName="";document.getElementById("csvInfo").classList.add("hidden");document.getElementById("csvPreview").classList.add("hidden");document.getElementById("csvInput").value="";}

// Queue
function addToQueue(){
  const cid=document.getElementById("sendCampaign").value,subject=document.getElementById("subject").value,body=document.getElementById("editorBody").innerHTML;
  if(!cid) return alert("Choisissez une campagne"); if(!subject) return alert("Objet requis");
  let recipients=[];
  if(csvData.length){recipients=csvData.map(r=>{let s=subject,b=body;csvColumns.forEach(c=>{s=s.replace(new RegExp("{"+c+"}","gi"),r[c]||"");b=b.replace(new RegExp("{"+c+"}","gi"),r[c]||"");});return{id:Date.now()+"_"+Math.random().toString(36).substr(2,5),to:r.email,subject:s,body:b};});}
  else{const raw=prompt("Adresses email :");if(!raw)return;recipients=raw.split(/[\n,;]+/).map(e=>e.trim()).filter(e=>e.includes("@")).map(to=>({id:Date.now()+"_"+Math.random().toString(36).substr(2,5),to,subject,body}));}
  if(!recipients.length) return alert("Aucune adresse");
  chrome.runtime.sendMessage({action:"addToQueue",campaignId:cid,emails:recipients},res=>{alert("✅ "+res.queued+" dans la file");clearCsv();refreshAll();});
}

// Campaigns
function loadCampaignsForSend(){chrome.runtime.sendMessage({action:"getCampaigns"},c=>{const s=document.getElementById("sendCampaign");s.innerHTML=c.length?c.map(x=>'<option value="'+x.id+'">'+x.name+'</option>').join(""):'<option value="">— Aucune —</option>';if(c.length)onCampaignChange();});}
function onCampaignChange(){chrome.runtime.sendMessage({action:"getCampaigns"},c=>{const x=c.find(y=>y.id===document.getElementById("sendCampaign").value);if(x){document.getElementById("subject").value=x.subject||"";document.getElementById("editorBody").innerHTML=x.body||"";}});}
function refreshCampaigns(){chrome.runtime.sendMessage({action:"getCampaigns"},c=>{document.getElementById("campaignList").innerHTML=c.map(x=>'<div class="camp-card"><div><div class="item-name">'+x.name+'</div><div class="item-sub">Expéditeur: '+(x.senderId||"?")+'</div><div class="camp-stats"><span>📤 '+(x.stats.sent||0)+'</span><span>👁 '+(x.stats.opens||0)+'</span><span>🔗 '+(x.stats.clicks||0)+'</span></div></div><div style="display:flex;gap:4px"><button class="btn-outline btn-sm edit-camp" data-id="'+x.id+'">✏️</button><button class="btn-danger btn-sm del-camp" data-id="'+x.id+'">🗑</button></div></div>').join("");
  document.querySelectorAll(".edit-camp").forEach(b=>b.addEventListener("click",()=>chrome.runtime.sendMessage({action:"getCampaigns"},a=>openCampaignModal(a.find(y=>y.id===b.dataset.id)))));
  document.querySelectorAll(".del-camp").forEach(b=>b.addEventListener("click",()=>{if(confirm("Supprimer ?"))chrome.runtime.sendMessage({action:"deleteCampaign",id:b.dataset.id},refreshCampaigns);}));
});}

// Senders
function refreshSenders(){chrome.runtime.sendMessage({action:"getSenders"},s=>{document.getElementById("senderList").innerHTML=s.map(x=>'<div class="item-row"><div><div class="item-name">'+x.name+'</div><div class="item-sub">'+x.user+' · '+x.smtp+':'+x.port+'</div></div><div style="display:flex;gap:4px"><button class="btn-outline btn-sm edit-snd" data-id="'+x.id+'">✏️</button><button class="btn-danger btn-sm del-snd" data-id="'+x.id+'">🗑</button></div></div>').join("");
  document.querySelectorAll(".edit-snd").forEach(b=>b.addEventListener("click",()=>chrome.runtime.sendMessage({action:"getSenders"},a=>openSenderModal(a.find(y=>y.id===b.dataset.id)))));
  document.querySelectorAll(".del-snd").forEach(b=>b.addEventListener("click",()=>{if(confirm("Supprimer ?"))chrome.runtime.sendMessage({action:"deleteSender",id:b.dataset.id},refreshSenders);}));
});}

// Modal
function openCampaignModal(camp){document.getElementById("modalOverlay").classList.remove("hidden");document.getElementById("modalTitle").textContent=camp?"Modifier":"Nouvelle campagne";
  chrome.runtime.sendMessage({action:"getSenders"},senders=>{
    document.getElementById("modalFields").innerHTML='<input id="modCampId" type="hidden" value="'+(camp?camp.id:"")+'"><label>Nom</label><input id="modCampName" value="'+(camp?camp.name:"")+'"><label>Expéditeur</label><select id="modCampSender">'+senders.map(s=>'<option value="'+s.id+'"'+(camp&&camp.senderId===s.id?' selected':'')+'>'+s.name+'</option>').join("")+'</select><label>Objet</label><input id="modCampSubject" value="'+(camp?camp.subject:"")+'"><label>Message</label><div class="editor-toolbar" style="margin-top:0"><button onclick="execCmdModal(\'bold\')"><b>B</b></button><button onclick="execCmdModal(\'italic\')"><i>I</i></button></div><div id="modCampBody" class="editor-body" contenteditable="true" style="min-height:100px">'+(camp?camp.body:"")+'</div>';
    document.getElementById("btnModalSave").onclick=()=>{
      const c={id:document.getElementById("modCampId").value||"camp_"+Date.now(),name:document.getElementById("modCampName").value,senderId:document.getElementById("modCampSender").value,subject:document.getElementById("modCampSubject").value,body:document.getElementById("modCampBody").innerHTML,stats:camp?camp.stats:{sent:0,opens:0,clicks:0},createdAt:camp?camp.createdAt:Date.now()};
      if(!c.name)return alert("Nom requis");chrome.runtime.sendMessage({action:"saveCampaign",campaign:c},()=>{closeModal();refreshCampaigns();loadCampaignsForSend();});
    };
  });
}
function openSenderModal(snd){document.getElementById("modalOverlay").classList.remove("hidden");document.getElementById("modalTitle").textContent=snd?"Modifier":"Nouvel expéditeur";
  document.getElementById("modalFields").innerHTML='<input id="modSndId" type="hidden" value="'+(snd?snd.id:"")+'"><label>Nom</label><input id="modSndName" value="'+(snd?snd.name:"")+'"><label>SMTP</label><input id="modSndSmtp" value="'+(snd?snd.smtp:"smtp.stackmail.com")+'"><label>Port</label><input id="modSndPort" type="number" value="'+(snd?snd.port:465)+'"><label>Email</label><input id="modSndUser" value="'+(snd?snd.user:"")+'"><label>Mot de passe SMTP</label><input id="modSndPass" type="password" value="'+(snd?snd.pass:"")+'"><label>Nom affiché</label><input id="modSndSender" value="'+(snd?snd.senderName:"Martin")+'">';
  document.getElementById("btnModalSave").onclick=()=>{
    const s={id:document.getElementById("modSndId").value||document.getElementById("modSndName").value.toLowerCase().replace(/\s+/g,"-"),name:document.getElementById("modSndName").value,smtp:document.getElementById("modSndSmtp").value,port:parseInt(document.getElementById("modSndPort").value)||465,user:document.getElementById("modSndUser").value,pass:document.getElementById("modSndPass").value,senderName:document.getElementById("modSndSender").value};
    if(!s.name||!s.user)return alert("Nom et email requis");chrome.runtime.sendMessage({action:"saveSender",sender:s},()=>{closeModal();refreshSenders();});
  };
}
function closeModal(){document.getElementById("modalOverlay").classList.add("hidden");}
function saveModal(){document.getElementById("btnModalSave").onclick();}

// Stats
function refreshAll(){
  chrome.runtime.sendMessage({action:"getCampaigns"},camps=>{
    const t={sent:0,opens:0,clicks:0};camps.forEach(c=>{t.sent+=c.stats.sent||0;t.opens+=c.stats.opens||0;t.clicks+=c.stats.clicks||0;});
    ["stSent","stOpens","stClicks","hdrSent","hdrOpens","hdrClicks"].forEach(id=>{const el=document.getElementById(id);if(el)el.textContent=t[id.replace("st","").replace("hdr","").toLowerCase()]||0;});
    document.getElementById("campaignStatsList").innerHTML=camps.filter(c=>(c.stats.sent||0)>0).map(c=>'<div class="camp-card"><div><div class="item-name">'+c.name+'</div><div class="camp-stats"><span>📤 '+(c.stats.sent||0)+'</span><span>👁 '+(c.stats.opens||0)+'</span><span>🔗 '+(c.stats.clicks||0)+'</span></div></div></div>').join("");
  });
  chrome.runtime.sendMessage({action:"getAllQueues"},d=>{
    const panel=document.getElementById("queuePanel"),ct=document.getElementById("allQueues");
    if(!d||!d.queues)return;
    const entries=Object.entries(d.queues).filter(([,q])=>q.items&&q.items.length);
    if(!entries.length){if(panel)panel.classList.add("hidden");return;}
    if(panel)panel.classList.remove("hidden");
    if(ct)ct.innerHTML=entries.map(([cid,q])=>'<div class="item-row"><span>'+cid+' · '+q.items.length+' emails</span><span class="queue-badge '+(q.sending?'q-running':'q-paused')+'">'+(q.sending?'En cours':'En pause')+'</span>'+(q.sending?'<button class="btn-outline btn-sm stop-q" data-cid="'+cid+'">⏹</button>':'<button class="btn-success btn-sm start-q" data-cid="'+cid+'">▶</button>')+'</div>').join("");
    if(ct){ct.querySelectorAll(".start-q").forEach(b=>b.addEventListener("click",()=>chrome.runtime.sendMessage({action:"startSending",campaignId:b.dataset.cid},refreshAll)));ct.querySelectorAll(".stop-q").forEach(b=>b.addEventListener("click",()=>chrome.runtime.sendMessage({action:"stopSending",campaignId:b.dataset.cid},refreshAll)));}
  });
}

// Editor
function execCmd(cmd){document.execCommand(cmd,false,null);document.getElementById("editorBody").focus();}
function insertLink(){const url=prompt("URL:","https://");if(url)document.execCommand("createLink",false,url);}
function execCmdModal(cmd){document.execCommand(cmd,false,null);}
window.execCmd=execCmd;window.insertLink=insertLink;window.execCmdModal=execCmdModal;

// Config
function loadConfig(){chrome.runtime.sendMessage({action:"getSettings"},s=>{if(s){document.getElementById("cfgDelay").value=s.delay||80;document.getElementById("cfgStart").value=s.startTime||"08:00";document.getElementById("cfgEnd").value=s.endTime||"22:00";}});}
function saveConfig(){chrome.runtime.sendMessage({action:"saveSettings",settings:{delay:parseInt(document.getElementById("cfgDelay").value)||80,startTime:document.getElementById("cfgStart").value,endTime:document.getElementById("cfgEnd").value}},()=>alert("✅ Enregistré"));}
chrome.runtime.onMessage.addListener(m=>{if(m.action==="queuesUpdated")refreshAll();});
