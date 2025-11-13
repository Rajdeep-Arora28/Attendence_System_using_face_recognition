// mail.js
require('dotenv').config();
const nodemailer = require('nodemailer');

class MailSender {
  constructor(to, subject, htmlMessage) {
    if (!to) throw new Error('MailSender: "to" is required');
    this.to = to;
    this.subject = subject || '';
    this.html = htmlMessage || '';

    // transporter: using Gmail SMTP by default; switch to SMTP host if required
    this.transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.MAIL_USER,
        pass: process.env.MAIL_PASS,
      },
    });

    this.from = process.env.MAIL_FROM || process.env.MAIL_USER;
  }

  async send() {
    try {
      const mailOptions = {
        from: this.from,
        to: this.to,
        subject: this.subject,
        html: this.html,
      };

      const info = await this.transporter.sendMail(mailOptions);
      console.log('✅ Email sent:', info.response);
      return info;
    } catch (err) {
      // keep error message non-sensitive in logs if needed
      console.error('❌ Error sending email:', err && err.message ? err.message : err);
      throw err;
    }
  }
}

module.exports = MailSender;

