const nodemailer = require("nodemailer");
const crypto = require("crypto");

const ACCOUNTS = {
  vendirect: { host: "smtp.stackmail.com", port: 465, user: "hello@vendirect.lu", pass: process.env.SMTP_VENDIRECT, name: "Vendirect.lu" },
  together: { host: "smtp.stackmail.com", port: 465, user: "martin@together-immo.lu", pass: process.env.SMTP_TOGETHER, name: "Together Immo" },
};

function hashEmail(email) {
  return crypto.createHash("sha256").update(email).digest("hex").substring(0, 12);
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const b = req.body;
  const sender = b.sender || "vendirect";
  const account = ACCOUNTS[sender];
  if (!account) return res.status(400).json({ error: "Unknown sender" });
  if (!account.pass) return res.status(500).json({ error: "SMTP not configured: "+sender });

  const emails = String(b.recipients || "").split(/[\n,;]+/).map(function(e){return e.trim()}).filter(function(e){return e.includes("@")});
  if (!emails.length) return res.status(400).json({ error: "No valid emails" });

  const transporter = nodemailer.createTransport({
    host: account.host, port: account.port, secure: true,
    auth: { user: account.user, pass: account.pass },
    tls: { rejectUnauthorized: false },
  });

  let sent = 0, errors = [];
  for (let i = 0; i < emails.length; i++) {
    const email = emails[i];
    const rid = hashEmail(email);
    const pixel = '<img src="https://vendirect.lu/api/track/open?id='+rid+'&campaign='+sender+'" width="1" height="1" alt="" />';
    try {
      await transporter.sendMail({ from: '"'+account.name+'" <'+account.user+'>', to: email, subject: b.subject || "", html: (b.body || "") + pixel });
      sent++;
    } catch (e) { errors.push(email+": "+e.message); }
    if (i < emails.length - 1 && (b.delay || 0) > 0) {
      await new Promise(function(r){setTimeout(r, (b.delay||80)*1000)});
    }
  }
  return res.json({ sent: sent, total: emails.length, errors: errors });
};
