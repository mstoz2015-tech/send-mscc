// MSCC Send v2 — Background Worker
const API_URL = "https://send.mscc.lu/api/send";

let queue = [];
let sending = false;
let timer = null;

const DEFAULT_CAMPAIGNS = [
  { id: "vendirect", name: "Vendirect.lu", smtp: "smtp.stackmail.com", port: 465, user: "hello@vendirect.lu", senderName: "Martin" },
  { id: "together", name: "Together Immo", smtp: "smtp.stackmail.com", port: 465, user: "martin@together-immo.lu", senderName: "Martin" }
];

const DEFAULTS = {
  delay: 80, startTime: "08:00", endTime: "22:00", activeCampaign: "vendirect"
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(["campaigns"], (d) => {
    if (!d.campaigns) chrome.storage.local.set({ campaigns: DEFAULT_CAMPAIGNS });
  });
  chrome.storage.local.get(["settings"], (d) => {
    if (!d.settings) chrome.storage.local.set({ settings: DEFAULTS });
  });
  chrome.storage.local.set({ queue: [], stats: { sent: 0, opens: 0, clicks: 0 } });
});

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  switch (msg.action) {
    case "getQueue": respond({ queue, sending }); break;
    case "addToQueue":
      queue.push(...msg.emails);
      chrome.storage.local.set({ queue });
      respond({ queued: queue.length }); break;
    case "clearQueue": queue = []; chrome.storage.local.set({ queue: [] }); respond({ ok: true }); break;
    case "startSending": startSending(); respond({ ok: true }); break;
    case "stopSending": stopSending(); respond({ ok: true }); break;
    case "getStats":
      chrome.storage.local.get(["stats"], (d) => respond(d.stats || { sent: 0, opens: 0, clicks: 0 }));
      return true;
    case "getSettings":
      chrome.storage.local.get(["settings"], (d) => respond(d.settings || DEFAULTS));
      return true;
    case "saveSettings":
      chrome.storage.local.set({ settings: msg.settings }, () => respond({ ok: true })); return true;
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
        chrome.storage.local.set({ campaigns }, () => respond({ ok: true }));
      });
      return true;
  }
});

function isInWindow(settings) {
  const m = new Date().getHours() * 60 + new Date().getMinutes();
  const [sh, sm] = settings.startTime.split(":").map(Number);
  const [eh, em] = settings.endTime.split(":").map(Number);
  return m >= sh * 60 + sm && m <= eh * 60 + em;
}

async function startSending() {
  if (sending || !queue.length) return;
  sending = true;
  const data = await chrome.storage.local.get(["settings"]);
  const s = data.settings || DEFAULTS;

  timer = setInterval(async () => {
    if (!isInWindow(s)) return;
    if (!queue.length) { stopSending(); return; }

    const email = queue[0];
    email.status = "sending";
    chrome.runtime.sendMessage({ action: "queueUpdated", queue }).catch(() => {});

    try {
      const res = await fetch(API_URL, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender: s.activeCampaign, recipients: email.to, subject: email.subject, body: email.body, delay: 0 })
      });
      const result = await res.json();
      email.status = result.sent > 0 ? "sent" : "error";
      if (result.sent) {
        const statsData = await chrome.storage.local.get(["stats"]);
        const stats = statsData.stats || { sent: 0, opens: 0, clicks: 0 };
        stats.sent = (stats.sent || 0) + result.sent;
        await chrome.storage.local.set({ stats });
      }
    } catch (e) { email.status = "error"; }

    queue.shift();
    await chrome.storage.local.set({ queue });
    chrome.runtime.sendMessage({ action: "queueUpdated", queue }).catch(() => {});
  }, s.delay * 1000);
}

function stopSending() { sending = false; if (timer) clearInterval(timer); timer = null; }
