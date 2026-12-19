const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

const OUTBOX_DIR = path.join(__dirname, '..', '..', 'media', 'sent_emails');

function getDeliveryConfig() {
  const host = process.env.EMAIL_HOST || '';
  const port = Number(process.env.EMAIL_PORT || 587);
  const secure = process.env.EMAIL_SECURE === 'true';
  const user = (process.env.EMAIL_USER || '').trim();
  const pass = (process.env.EMAIL_PASS || '').trim();
  const fromEmail = (process.env.DEFAULT_FROM_EMAIL || 'tpo@placementassistant.edu').trim();

  const useSmtp = Boolean(host && user && pass);
  return {
    deliveryMode: useSmtp ? 'SMTP' : 'LOCAL_OUTBOX',
    fromEmail,
    host,
    port,
    secure,
    user,
    pass,
  };
}

function formatTemplate(template, context) {
  return String(template || '').replace(/\{([a-zA-Z0-9_]+)\}/g, (full, key) => {
    return Object.prototype.hasOwnProperty.call(context, key) && context[key] !== undefined && context[key] !== null
      ? String(context[key])
      : full;
  });
}

async function sendBulkEmails(messages) {
  const cfg = getDeliveryConfig();
  fs.mkdirSync(OUTBOX_DIR, { recursive: true });

  if (cfg.deliveryMode === 'SMTP') {
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: { user: cfg.user, pass: cfg.pass },
    });

    for (const msg of messages) {
      await transporter.sendMail({
        from: cfg.fromEmail,
        to: msg.to,
        subject: msg.subject,
        text: msg.text,
      });
    }
    return { deliveryMode: 'SMTP', fromEmail: cfg.fromEmail, sentCount: messages.length };
  }

  // LOCAL_OUTBOX: write clean .eml files via Nodemailer streamTransport so every mail is inspectable locally
  const transporter = nodemailer.createTransport({
    streamTransport: true,
    newline: 'unix',
    buffer: true,
  });

  const stamp = Date.now();
  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i];
    const info = await transporter.sendMail({
      from: cfg.fromEmail,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
    });
    const safeTo = msg.to.replace(/[^a-zA-Z0-9._-]/g, '_');
    const filePath = path.join(OUTBOX_DIR, `${stamp}_${i + 1}_${safeTo}.eml`);
    fs.writeFileSync(filePath, info.message);
  }

  return { deliveryMode: 'LOCAL_OUTBOX', fromEmail: cfg.fromEmail, sentCount: messages.length };
}

module.exports = {
  OUTBOX_DIR,
  getDeliveryConfig,
  formatTemplate,
  sendBulkEmails,
};
