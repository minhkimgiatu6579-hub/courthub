// Gửi email.
// - Có GMAIL_USER + GMAIL_APP_PASSWORD: gửi thật qua Gmail.
// - Có SMTP_HOST (+ SMTP_PORT, SMTP_USER, SMTP_PASS): gửi qua máy chủ SMTP bất kỳ.
// - Không cấu hình gì: dùng hộp thư thử Ethereal (không gửi thật, mỗi thư có link xem trước).
// Thư được gửi NGẦM sau khi thao tác xong: mạng hay Gmail lỗi thì việc đặt sân vẫn thành công.
const nodemailer = require('nodemailer');
const EmailLog = require('../models/EmailLog');

let transportPromise = null;

function getTransport() {
  if (!transportPromise) {
    transportPromise = (async () => {
      const { GMAIL_USER, GMAIL_APP_PASSWORD, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;
      if (GMAIL_USER && GMAIL_APP_PASSWORD) {
        return {
          mode: 'gmail', from: MAIL_FROM || `CourtHub <${GMAIL_USER}>`,
          t: nodemailer.createTransport({ service: 'gmail', auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD.replace(/\s+/g, '') } })
        };
      }
      if (SMTP_HOST) {
        const port = Number(SMTP_PORT) || 587;
        return {
          mode: 'smtp', from: MAIL_FROM || `CourtHub <${SMTP_USER}>`,
          t: nodemailer.createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined })
        };
      }
      const acc = await nodemailer.createTestAccount();
      return {
        mode: 'ethereal', from: 'CourtHub <no-reply@courthub.vn>',
        t: nodemailer.createTransport({ host: acc.smtp.host, port: acc.smtp.port, secure: acc.smtp.secure, auth: { user: acc.user, pass: acc.pass } })
      };
    })().catch((err) => { transportPromise = null; throw err; });
  }
  return transportPromise;
}

async function send({ to, subject, html, text, attachments, kind, user }) {
  let mode = 'none';
  try {
    const tr = await getTransport();
    mode = tr.mode;
    const info = await tr.t.sendMail({ from: tr.from, to, subject, html, text, attachments });
    const previewUrl = tr.mode === 'ethereal' ? nodemailer.getTestMessageUrl(info) || undefined : undefined;
    return EmailLog.create({ to, subject, kind, mode, status: 'sent', previewUrl, user });
  } catch (err) {
    console.error('Gửi email lỗi:', err.message);
    return EmailLog.create({ to, subject, kind, mode, status: 'failed', error: String(err.message).slice(0, 300), user }).catch(() => null);
  }
}

// Gửi ngầm, không bắt người dùng chờ
function sendLater(opts) {
  setImmediate(() => { send(opts).catch(() => {}); });
}

module.exports = { send, sendLater };
