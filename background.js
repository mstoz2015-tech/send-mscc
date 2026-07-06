// MSCC Send v4 — Background with chrome.alarms for persistence
const API_URL = "https://send.mscc.lu/api/send";
const ALARM_NAME = "mscc-send-tick";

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
  if (!d.senders || !d.senders.length) await chrome.storage.local.set({ senders: DEFAULT_SENDERS });
  else {
    // Migrate: add passwords to existing senders if missing
    const updated = d.senders.map(s => {
      if (!s.pass && DEFAULT_SENDERS.find(ds => ds.id === s.id)) {
        return { ...s, pass: DEFAULT_SENDERS.find(ds => ds.id === s.id)?.pass || "" };
      }
      return s;
    });
    await chrome.storage.local.set({ senders: updated });
  }
  if (!d.campaigns) await chrome.storage.local.set({ campaigns: DEFAULT_CAMPAIGNS });
  if (!d.settings) await chrome.storage.local.set({ settings: { delay: 80, startTime: "08:00", endTime: "22:00" } });
  await chrome.storage.local.set({ queues: {}, recentRecipients: [] });
});

// Restore queues and resume any active sending on startup
chrome.runtime.onStartup.addListener(async () => {
  const data = await chrome.storage.local.get(["queues", "settings"]);
  if (data.queues) {
    queues = data.queues;
    // Reset sending flags
    Object.values(queues).forEach(q => q.sending = false);
    // Resume any queue that has items
    const hasItems = Object.values(queues).some(q => q.items && q.items.length);
    if (hasItems) startAlarm();
  }
});

// Also restore when service worker wakes up
(async () => {
  const data = await chrome.storage.local.get(["queues"]);
  if (data.queues) queues = data.queues;
})();

// ALARM HANDLER — fires every N seconds when sending is active
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;

  const settingsData = await chrome.storage.local.get(["settings"]);
  const s = settingsData.settings || {};

  // Check time window
  const m = new Date().getHours() * 60 + new Date().getMinutes();
  const [sh, sm] = (s.startTime || "08:00").split(":").map(Number);
  const [eh, em] = (s.endTime || "22:00").split(":").map(Number);
  if (m < sh * 60 + sm || m > eh * 60 + em) return;

  // Find first campaign with items
  const activeCampaigns = Object.entries(queues).filter(([, q]) => q.items && q.items.length && q.sending);
  if (!activeCampaigns.length) {
    chrome.alarms.clear(ALARM_NAME);
    return;
  }

  for (const [campaignId, q] of activeCampaigns) {
    if (!q.items.length) continue;
    const email = q.items[0];

    // Get sender config
    const senderData = await chrome.storage.local.get(["senders", "campaigns"]);
    const camp = (senderData.campaigns || []).find(c => c.id === campaignId);
    const senderId = camp ? camp.senderId : "vendirect";
    const sender = (senderData.senders || []).find(s => s.id === senderId);
    const smtpConfig = sender ? { host: sender.smtp, port: sender.port, user: sender.user, pass: sender.pass || "", senderName: sender.senderName } : null;

    try {
      const res = await fetch(API_URL, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ smtp: smtpConfig, recipients: email.to, subject: email.subject, body: email.body, campaign: campaignId, delay: 0 })
      });
      const result = await res.json();
      if (result.sent > 0) {
        const campsData = await chrome.storage.local.get(["campaigns"]);
        const camps = campsData.campaigns || [];
        const c = camps.find(x => x.id === campaignId);
        if (c) { c.stats.sent = (c.stats.sent || 0) + result.sent; await chrome.storage.local.set({ campaigns: camps }); }
      }
    } catch (e) {}

    q.items.shift();
    await chrome.storage.local.set({ queues: JSON.parse(JSON.stringify(queues)) });
    chrome.runtime.sendMessage({ action: "queuesUpdated" }).catch(() => {});
  }

  // Stop alarm if all queues empty
  const stillActive = Object.values(queues).some(q => q.items && q.items.length && q.sending);
  if (!stillActive) chrome.alarms.clear(ALARM_NAME);
});

function startAlarm() {
  chrome.storage.local.get(["settings"], (d) => {
    const delay = (d.settings?.delay || 80);
    // chrome.alarms minimum period is ~0.5 minutes (30s). Use the configured delay.
    const period = Math.max(0.5, delay / 60);
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: period });
  });
}

// MESSAGING
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  switch (msg.action) {
    case "getAllQueues":
      respond({ queues: Object.fromEntries(Object.entries(queues).map(([k, v]) => [k, { items: v.items || [], sending: v.sending || false }])) });
      break;
    case "addToQueue":
      if (!queues[msg.campaignId]) queues[msg.campaignId] = { items: [], sending: false };
      queues[msg.campaignId].items.push(...msg.emails);
      chrome.storage.local.set({ queues: JSON.parse(JSON.stringify(queues)) });
      respond({ queued: queues[msg.campaignId].items.length });
      break;
    case "clearQueue":
      if (queues[msg.campaignId]) { queues[msg.campaignId].items = []; queues[msg.campaignId].sending = false; chrome.storage.local.set({ queues: JSON.parse(JSON.stringify(queues)) }); }
      respond({ ok: true }); break;
    case "startSending":
      if (queues[msg.campaignId] && queues[msg.campaignId].items.length) {
        queues[msg.campaignId].sending = true;
        chrome.storage.local.set({ queues: JSON.parse(JSON.stringify(queues)) });
        startAlarm();
      }
      respond({ ok: true }); break;
    case "stopSending":
      if (queues[msg.campaignId]) { queues[msg.campaignId].sending = false; chrome.storage.local.set({ queues: JSON.parse(JSON.stringify(queues)) }); }
      respond({ ok: true }); break;
    case "getCampaigns":
      chrome.storage.local.get(["campaigns"], d => respond(d.campaigns || [])); return true;
    case "saveCampaign":
      chrome.storage.local.get(["campaigns"], d => {
        const list = d.campaigns || []; const idx = list.findIndex(c => c.id === msg.campaign.id);
        const camp = { ...msg.campaign, updatedAt: Date.now() };
        if (!camp.createdAt) camp.createdAt = Date.now();
        if (!camp.stats) camp.stats = { sent: 0, opens: 0, clicks: 0 };
        if (idx >= 0) list[idx] = camp; else list.push(camp);
        chrome.storage.local.set({ campaigns: list }, () => respond({ ok: true }));
      }); return true;
    case "deleteCampaign":
      chrome.storage.local.get(["campaigns"], d => {
        chrome.storage.local.set({ campaigns: (d.campaigns || []).filter(c => c.id !== msg.id) }, () => {
          delete queues[msg.id]; chrome.storage.local.set({ queues: JSON.parse(JSON.stringify(queues)) }); respond({ ok: true });
        });
      }); return true;
    case "getSenders":
      chrome.storage.local.get(["senders"], d => respond(d.senders || [])); return true;
    case "saveSender":
      chrome.storage.local.get(["senders"], d => {
        const list = d.senders || []; const idx = list.findIndex(s => s.id === msg.sender.id);
        if (idx >= 0) list[idx] = msg.sender; else list.push(msg.sender);
        chrome.storage.local.set({ senders: list }, () => respond({ ok: true }));
      }); return true;
    case "deleteSender":
      chrome.storage.local.get(["senders"], d => {
        chrome.storage.local.set({ senders: (d.senders || []).filter(s => s.id !== msg.id) }, () => respond({ ok: true }));
      }); return true;
    case "getSettings":
      chrome.storage.local.get(["settings"], d => respond(d.settings || {})); return true;
    case "saveSettings":
      chrome.storage.local.set({ settings: msg.settings }, () => respond({ ok: true })); return true;
  }
});
