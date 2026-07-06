// MSCC Send v3 — Background (senders + campaigns separated)
const API_URL = "https://send.mscc.lu/api/send";

let queues = {};

const DEFAULT_SENDERS = [
  { id: "vendirect", name: "Vendirect.lu", smtp: "smtp.stackmail.com", port: 465, user: "hello@vendirect.lu", pass: "Schouwi@9696!", senderName: "Martin" },
  { id: "together", name: "Together Immo", smtp: "smtp.stackmail.com", port: 465, user: "martin@together-immo.lu", pass: "London@2003!", senderName: "Martin" }
];

const DEFAULT_CAMPAIGNS = [
  { id: "c1", name: "Selfhome → Vendirect", senderId: "vendirect", subject: "On a lancé Vendirect.lu", body: "<p>Bonjour,</p><p>...</p>", createdAt: Date.now(), stats: { sent: 0, opens: 0, clicks: 0 } }
];

chrome.runtime.onInstalled.addListener(async () => {
  const d = await chrome.storage.local.get(["senders", "campaigns", "settings"]);
  if (!d.senders) await chrome.storage.local.set({ senders: DEFAULT_SENDERS });
  if (!d.campaigns) await chrome.storage.local.set({ campaigns: DEFAULT_CAMPAIGNS });
  if (!d.settings) await chrome.storage.local.set({ settings: { delay: 80, startTime: "08:00", endTime: "22:00" } });
  await chrome.storage.local.set({ queues: {}, recentRecipients: [] });
});

chrome.storage.local.get(["queues"], (d) => {
  if (d.queues) { queues = d.queues; Object.values(queues).forEach(q => { q.sending = false; q.timer = null; }); }
});

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  switch (msg.action) {
    // Senders
    case "getSenders":
      chrome.storage.local.get(["senders"], d => respond(d.senders || [])); return true;
    case "saveSender":
      chrome.storage.local.get(["senders"], d => {
        const list = d.senders || [];
        const idx = list.findIndex(s => s.id === msg.sender.id);
        if (idx >= 0) list[idx] = msg.sender; else list.push(msg.sender);
        chrome.storage.local.set({ senders: list }, () => respond({ ok: true }));
      }); return true;
    case "deleteSender":
      chrome.storage.local.get(["senders"], d => {
        chrome.storage.local.set({ senders: (d.senders||[]).filter(s => s.id !== msg.id) }, () => respond({ ok: true }));
      }); return true;

    // Campaigns
    case "getCampaigns":
      chrome.storage.local.get(["campaigns"], d => respond(d.campaigns || [])); return true;
    case "saveCampaign":
      chrome.storage.local.get(["campaigns"], d => {
        const list = d.campaigns || [];
        const idx = list.findIndex(c => c.id === msg.campaign.id);
        const camp = { ...msg.campaign, updatedAt: Date.now() };
        if (!camp.createdAt) camp.createdAt = Date.now();
        if (!camp.stats) camp.stats = { sent: 0, opens: 0, clicks: 0 };
        if (idx >= 0) list[idx] = camp; else list.push(camp);
        chrome.storage.local.set({ campaigns: list }, () => respond({ ok: true }));
      }); return true;
    case "deleteCampaign":
      chrome.storage.local.get(["campaigns"], d => {
        chrome.storage.local.set({ campaigns: (d.campaigns||[]).filter(c => c.id !== msg.id) }, () => {
          delete queues[msg.id]; saveQueues(); respond({ ok: true });
        });
      }); return true;

    // Queue
    case "getAllQueues":
      respond({ queues: Object.fromEntries(Object.entries(queues).map(([k,v]) => [k, { items: v.items||[], sending: v.sending||false }])) }); break;
    case "addToQueue":
      if (!queues[msg.campaignId]) queues[msg.campaignId] = { items: [], sending: false };
      queues[msg.campaignId].items.push(...msg.emails);
      saveQueues(); respond({ queued: queues[msg.campaignId].items.length }); break;
    case "clearQueue":
      if (queues[msg.campaignId]) { queues[msg.campaignId].items = []; stopSending(msg.campaignId); saveQueues(); }
      respond({ ok: true }); break;
    case "startSending": startSending(msg.campaignId); respond({ ok: true }); break;
    case "stopSending": stopSending(msg.campaignId); respond({ ok: true }); break;

    // Settings
    case "getSettings":
      chrome.storage.local.get(["settings"], d => respond(d.settings || {})); return true;
    case "saveSettings":
      chrome.storage.local.set({ settings: msg.settings }, () => respond({ ok: true })); return true;

    // Recent recipients (for stats display)
    case "getRecent":
      chrome.storage.local.get(["recentRecipients"], d => respond(d.recentRecipients || [])); return true;
    case "addRecent":
      chrome.storage.local.get(["recentRecipients"], d => {
        const list = [msg.recipient, ...(d.recentRecipients||[])].slice(0, 100);
        chrome.storage.local.set({ recentRecipients: list }, () => respond({ ok: true }));
      }); return true;
  }
});

function saveQueues() { chrome.storage.local.set({ queues: JSON.parse(JSON.stringify(queues)) }); }

async function startSending(campaignId) {
  if (!queues[campaignId] || queues[campaignId].sending || !queues[campaignId].items.length) return;
  const q = queues[campaignId]; q.sending = true;
  const data = await chrome.storage.local.get(["settings", "campaigns"]);
  const s = data.settings || {};
  const camp = (data.campaigns || []).find(c => c.id === campaignId);
  const senderId = camp ? camp.senderId : "vendirect";
  const delay = s.delay || 80;

  q.timer = setInterval(async () => {
    const m = new Date().getHours()*60 + new Date().getMinutes();
    const [sh,sm] = (s.startTime||"08:00").split(":").map(Number);
    const [eh,em] = (s.endTime||"22:00").split(":").map(Number);
    if (m < sh*60+sm || m > eh*60+em) return;
    if (!q.items.length) { stopSending(campaignId); return; }

    const email = q.items[0];
    try {
      // Look up sender SMTP config
      const senderData = await chrome.storage.local.get(["senders"]);
      const sender = (senderData.senders || []).find(s => s.id === senderId);
      const smtpConfig = sender ? { host: sender.smtp, port: sender.port, user: sender.user, pass: sender.pass || "", senderName: sender.senderName } : null;

      const res = await fetch(API_URL, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          smtp: smtpConfig,
          recipients: email.to, subject: email.subject, body: email.body,
          campaign: campaignId, delay: 0
        })
      });
      const result = await res.json();
      if (result.sent > 0) {
        chrome.storage.local.get(["campaigns"], d => {
          const camps = d.campaigns || [];
          const c = camps.find(x => x.id === campaignId);
          if (c) { c.stats.sent = (c.stats.sent||0) + result.sent; chrome.storage.local.set({ campaigns: camps }); }
        });
        chrome.runtime.sendMessage({ action: "addRecent", recipient: { email: email.to, opened: false, clicked: false, campaignId } }).catch(()=>{});
      }
    } catch(e) {}

    q.items.shift(); saveQueues();
    chrome.runtime.sendMessage({ action: "queuesUpdated" }).catch(()=>{});
  }, delay * 1000);
}

function stopSending(cid) {
  if (!queues[cid]) return;
  queues[cid].sending = false;
  if (queues[cid].timer) clearInterval(queues[cid].timer);
  queues[cid].timer = null; saveQueues();
}
