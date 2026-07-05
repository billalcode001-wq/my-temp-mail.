const express = require('express');
const ImapClient = require('emailjs-imap-client').default;
const { simpleParser } = require('mailparser');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// ফ্রি মেমোরি পুল (ভ্যারিয়েবল)
global.mailPool = global.mailPool || [];
global.currentSession = global.currentSession || null;

function getImapConfig(email, password) {
    const domain = email.split('@')[1];
    let host = domain.includes('gmail.com') ? 'imap.gmail.com' :
               (domain.includes('outlook.com') || domain.includes('hotmail.com')) ? 'outlook.office365.com' :
               domain.includes('att.net') ? 'imap.mail.att.net' :
               domain.includes('yahoo.com') ? 'imap.mail.yahoo.com' : `imap.${domain}`;
    return { host, port: 993, auth: { user: email, pass: password }, secure: true };
}

app.post('/api/upload', (req, res) => {
    const { rawText } = req.body;
    rawText.split('\n').forEach(line => {
        if(line.includes('|')) {
            const [email, password] = line.trim().split('|');
            if(email && password) global.mailPool.push({ email, password, status: 'Available' });
        }
    });
    res.json({ success: true, message: `${global.mailPool.length} টি মেইল লোড হয়েছে।` });
});

app.get('/api/request-mail', (req, res) => {
    const availableMail = global.mailPool.find(m => m.status === 'Available');
    if (!availableMail) return res.status(400).json({ error: 'ফ্রি মেইল নেই!' });
    availableMail.status = 'Busy';
    global.currentSession = availableMail;
    res.json({ email: availableMail.email });
});

app.get('/api/check-inbox', async (req, res) => {
    if (!global.currentSession) return res.status(400).json({ error: 'কোনো মেইল একটিভ নেই।' });
    const config = getImapConfig(global.currentSession.email, global.currentSession.password);
    const client = new ImapClient(config.host, config.port, { auth: config.auth, useSecureTransport: true });
    try {
        await client.connect();
        await client.selectMailbox('INBOX');
        const messages = await client.listMessages('INBOX', '*:*', ['uid', 'flags', 'body[]']);
        if (messages.length === 0) {
            await client.close();
            return res.json({ subject: 'No mail yet', body: 'অপেক্ষা করা হচ্ছে...' });
        }
        const parsed = await simpleParser(messages[0]['body[]']);
        await client.close();
        res.json({ subject: parsed.subject, body: parsed.text || parsed.html });
    } catch (err) {
        res.json({ subject: 'Error', body: 'লগইন ব্যর্থ! অ্যাপ পাসওয়ার্ড চেক করুন।' });
    }
});

app.post('/api/end-session', (req, res) => {
    if (global.currentSession) {
        global.currentSession.status = 'Used';
        global.currentSession = null;
        res.json({ success: true });
    } else {
        res.status(400).json({ error: 'কোনো সেশন নেই।' });
    }
});

module.exports = app;
