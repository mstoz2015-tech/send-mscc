const crypto = require("crypto");

const TOKEN = process.env.SUPABASE_TOKEN || "";
const SUPABASE_URL = process.env.SUPABASE_URL || "";

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

module.exports = async (req, res) => {
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  const campaign = url.searchParams.get("campaign") || "default";
  if (!id) return res.status(400).end();

  if (SUPABASE_URL && TOKEN) {
    try {
      await fetch(SUPABASE_URL + "/rest/v1/tracking_events", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + TOKEN, "apikey": TOKEN },
        body: JSON.stringify({
          recipient_id: id, event_type: "open", campaign: campaign,
          ip: req.headers.get("x-forwarded-for") || null,
          user_agent: req.headers.get("user-agent") || null,
        }),
      });
    } catch(e) {}
  }
  res.setHeader("Content-Type", "image/gif");
  res.setHeader("Cache-Control", "no-cache");
  res.send(PIXEL);
};
