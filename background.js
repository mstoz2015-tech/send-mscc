// MSCC Send v2.1 — Multi-queue background worker
const API_URL = "https://send.mscc.lu/api/send";

// queues: { [campaignId]: { items: [], timer: null, sending: false, delay: 80, startTime: "08:00", endTime: "22:00" } }
let queues = {};

const DEFAULT_CAMPAIGNS = [
  { id: "vendirect", name: "Vendirect.lu", smtp: "smtp.stackmail.com", port: 465, user: "hello@vendirect.lu", senderName: "Martin" },
  { id: "together", name: "Together Immo", smtp: "smtp.stackmail.com", port: 465, user: "martin@together-immo.lu", senderName: "Martin" }
];

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get(["campaigns", "settings"]);
  if (!data.campaigns) await chrome.storage.local.set({ campaigns: DEFAULT_CAMPAIGNS });
  if (!data.settings) await chrome.storage.local.set({ settings: { delay: 80, startTime: "08:00", endTime: "22:00", activeCampaign: "vendirect" } });
  await chrome.storage.local.set({ queues: {}, stats: { sent: 0, opens: 0, clicks: 0 } });
});

// Load queues from storage on startup
chrome.storage.local.get(["queues"], (d) => {
  if (d.queues) {
    // Restore queues but reset sending state
    Object.keys(d.queues).forEach((cid) => {
      d.queues[cid].sending = false;
      d.queues[cid].timer = null;
      if (!d.queues[cid].items) d.queues[cid].items = [];
    });
    queues = d.queues;
  }
});

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  switch (msg.action) {
    case "getAllQueues":
      respond({ queues: Object.fromEntries(Object.entries(queues).map(([k,v]) => [k, { items: v.items || [], sending: v.sending || false }])) });
      break;

    case "addToQueue":
      if (!queues[msg.campaignId]) queues[msg.campaignId] = { items: [], sending: false, timer: null };
      queues[msg.campaignId].items.push(...msg.emails);
      saveQueues();
      respond({ queued: queues[msg.campaignId].items.length });
      break;

    case "clearQueue":
      if (queues[msg.campaignId]) {
        queues[msg.campaignId].items = [];
        stopSending(msg.campaignId);
        saveQueues();
      }
      respond({ ok: true });
      break;

    case "startSending":
      startSending(msg.campaignId);
      respond({ ok: true });
      break;

    case "stopSending":
      stopSending(msg.campaignId);
      respond({ ok: true });
      break;

    case "getStats":
      chrome.storage.local.get(["stats"], (d) => respond(d.stats || { sent: 0, opens: 0, clicks: 0 }));
      return true;

    case "getSettings":
      chrome.storage.local.get(["settings"], (d) => respond(d.settings || { delay: 80, startTime: "08:00", endTime: "22:00" }));
      return true;

    case "saveSettings":
      chrome.storage.local.set({ settings: msg.settings }, () => respond({ ok: true }));
      return true;

    case "getCampaigns":
      chrome.storage.local.get(["campaigns"], (d) => respond(d.campaigns || DEFAULT_CAMPAIGNS));
      return true;

    case "saveCampaign":
      chrome.storage.local.get(["campaigns"], (d) => {
        const campaigns = d.campaigns || [];
        const idx = campaigns.findIndex((c) => c.id === msg.campaign.id);
        if (idx >= 0) campaigns[idx] = msg.campaign; else campaigns.push(msg.campaign);
        chrome.storage.local.set({ campaigns }, () => respond({ ok: true }));
      });
      return true;

    case "deleteCampaign":
      chrome.storage.local.get(["campaigns"], (d) => {
        const campaigns = (d.campaigns || []).filter((c) => c.id !== msg.id);
        chrome.storage.local.set({ campaigns }, () => {
          delete queues[msg.id];
          saveQueues();
          respond({ ok: true });
        });
      });
      return true;
  }
});

function isInWindow(startTime, endTime) {
  const m = new Date().getHours() * 60 + new Date().getMinutes();
  const [sh, sm] = startTime.split(":").map(Number);
  const [eh, em] = endTime.split(":").map(Number);
  return m >= sh * 60 + sm && m <= eh * 60 + em;
}

function saveQueues() {
  chrome.storage.local.set({ queues: JSON.parse(JSON.stringify(queues)) });
}

async function startSending(campaignId) {
  if (!queues[campaignId]) return;
  const q = queues[campaignId];
  if (q.sending || !q.items.length) return;
  q.sending = true;

  const data = await chrome.storage.local.get(["settings"]);
  const s = data.settings || { delay: 80, startTime: "08:00", endTime: "22:00" };
  const delay = q.delay || s.delay;

  q.timer = setInterval(async () => {
    if (!isInWindow(s.startTime, s.endTime)) return;
    if (!q.items.length) { stopSending(campaignId); return; }

    const email = q.items[0];
    try {
      const res = await fetch(API_URL, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender: campaignId, recipients: email.to, subject: email.subject, body: email.body, delay: 0 })
      });
      const result = await res.json();
      if (result.sent) {
        const statsData = await chrome.storage.local.get(["stats"]);
        const stats = statsData.stats || { sent: 0, opens: 0, clicks: 0 };
        stats.sent = (stats.sent || 0) + result.sent;
        await chrome.storage.local.set({ stats });
      }
    } catch (e) {}

    q.items.shift();
    saveQueues();
    chrome.runtime.sendMessage({ action: "queuesUpdated" }).catch(() => {});
  }, delay * 1000);
}

function stopSending(campaignId) {
  if (!queues[campaignId]) return;
  queues[campaignId].sending = false;
  if (queues[campaignId].timer) clearInterval(queues[campaignId].timer);
  queues[campaignId].timer = null;
  saveQueues();
}
