const TOKEN = process.env.SUPABASE_TOKEN || "";
const SUPABASE_URL = process.env.SUPABASE_URL || "";

module.exports = async (req, res) => {
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  const campaign = url.searchParams.get("campaign") || "default";
  const dest = url.searchParams.get("url") || "/";
  if (!id) return res.redirect(302, dest);

  if (SUPABASE_URL && TOKEN) {
    try {
      await fetch(SUPABASE_URL + "/rest/v1/tracking_events", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + TOKEN, "apikey": TOKEN },
        body: JSON.stringify({
          recipient_id: id, event_type: "click", campaign: campaign, url: dest,
          ip: req.headers.get("x-forwarded-for") || null,
          user_agent: req.headers.get("user-agent") || null,
        }),
      });
    } catch(e) {}
  }
  res.redirect(302, dest);
};
