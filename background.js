// MSCC Send — Background Worker
const API_URL = "https://mscc-api.vercel.app/api/send";

let queue = [];
let sending = false;
let timer = null;

const DEFAULTS = {
  delay: 80, startTime: "08:00", endTime: "22:00",
  campaign: "vendirect", senderName: "Martin"
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ settings: DEFAULTS, stats: { sent: 0, opens: 0, clicks: 0 }, queue: [] });
});

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  switch (msg.action) {
    case "getQueue": respond({ queue, sending }); break;
    case "addToQueue":
      queue.push(...msg.emails);
      chrome.storage.local.set({ queue });
      respond({ queued: queue.length });
      break;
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
      chrome.storage.local.set({ settings: msg.settings }, () => respond({ ok: true }));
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
  if (sending) return;
  sending = true;
  const data = await chrome.storage.local.get(["settings"]);
  const s = data.settings || DEFAULTS;

  timer = setInterval(async () => {
    if (!isInWindow(s)) return;
    if (!queue.length) { stopSending(); return; }

    const email = queue[0];
    email.status = "sending";

    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sender: s.campaign,
          recipients: email.to,
          subject: email.subject,
          body: email.body,
          delay: 0
        })
      });
      const result = await res.json();
      email.status = result.sent > 0 ? "sent" : "error";

      const statsData = await chrome.storage.local.get(["stats"]);
      const stats = statsData.stats || { sent: 0, opens: 0, clicks: 0 };
      stats.sent = (stats.sent || 0) + (result.sent || 0);
      await chrome.storage.local.set({ stats });
    } catch (e) {
      email.status = "error";
    }

    queue.shift();
    await chrome.storage.local.set({ queue });
    chrome.runtime.sendMessage({ action: "queueUpdated", queue }).catch(() => {});
  }, s.delay * 1000);
}

function stopSending() {
  sending = false;
  if (timer) clearInterval(timer);
  timer = null;
}
