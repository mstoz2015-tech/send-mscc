const nodemailer = require("nodemailer");
const crypto = require("crypto");

function hashEmail(email) {
  return crypto.createHash("sha256").update(email).digest("hex").substring(0, 12);
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const b = req.body;

  // Accept SMTP config from the request body
  const smtp = {
    host: b.smtp?.host || b.host || "smtp.stackmail.com",
    port: b.smtp?.port || b.port || 465,
    user: b.smtp?.user || b.user || b.sender,
    pass: b.smtp?.pass || b.pass || "",
  };

  if (!smtp.user || !smtp.pass) {
    return res.status(400).json({ error: "SMTP user/pass missing" });
  }

  const senderName = b.smtp?.senderName || b.senderName || b.sender || "";
  const campaign = b.campaign || b.sender || "default";

  const emails = String(b.recipients || "").split(/[\n,;]+/).map(e => e.trim()).filter(e => e.includes("@"));
  if (!emails.length) return res.status(400).json({ error: "No valid emails" });

  const transporter = nodemailer.createTransport({
    host: smtp.host, port: smtp.port, secure: true,
    auth: { user: smtp.user, pass: smtp.pass },
    tls: { rejectUnauthorized: false },
  });

  let sent = 0, errors = [];
  for (let i = 0; i < emails.length; i++) {
    const email = emails[i];
    const rid = hashEmail(email);
    const pixel = '<img src="https://vendirect.lu/api/track/open?id='+rid+'&campaign='+campaign+'" width="1" height="1" alt="" />';
    try {
      await transporter.sendMail({
        from: '"'+senderName+'" <'+smtp.user+'>',
        to: email,
        subject: b.subject || "",
        html: (b.body || "") + pixel,
      });
      sent++;
    } catch (e) { errors.push(email+": "+e.message); }
    if (i < emails.length - 1 && (b.delay || 0) > 0) {
      await new Promise(r => setTimeout(r, (b.delay||80)*1000));
    }
  }
  return res.json({ sent, total: emails.length, errors });
};
