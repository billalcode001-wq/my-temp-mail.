const express = require('express');
const ImapClient = require('emailjs-imap-client').default;
const { simpleParser } = require('mailparser');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// সার্ভারলেস সেশন ম্যানেজমেন্টের জন্য (Vercel Global Bypass)
global.activeSession = global.activeSession || null;

function getImapConfig(email, password) {
    const domain = email.split('@')[1];
    let host = domain.includes('gmail.com') ? 'imap.gmail.com' :
               (domain.includes('outlook.com') || domain.includes('hotmail.com')) ? 'outlook.office365.com' :
               domain.includes('att.net') ? 'imap.mail.att.net' :
               domain.includes('yahoo.com') ? 'imap.mail.yahoo.com' : `imap.${domain}`;
    return { host, port: 993, auth: { user: email, pass: password }, secure: true };
}

// সরাসরি টেক্সট বক্স থেকেই মেইল রিকোয়েস্ট প্রসেস করা
app.post('/api/request-mail', (req, res) => {
    const { rawText } = req.body;
    if (!rawText) return res.status(400).json({ error: 'দয়া করে মেইল ও পাসওয়ার্ড ইনপুট দিন!' });

    const lines = rawText.split('\n');
    const availableMail = lines.find(line => line.includes('|'));

    if (!availableMail) return res.status(400).json({ error: 'সঠিক ফরম্যাটে কোনো মেইল পাওয়া যায়নি!' });

    const [email, password] = availableMail.trim().split('|');
    global.activeSession = { email, password };

    res.json({ email: email });
});

app.get('/api/check-inbox', async (req, res) => {
    if (!global.activeSession) return res.status(400).json({ error: 'কোনো মেইল একটিভ নেই।' });
    
    const config = getImapConfig(global.activeSession.email, global.activeSession.password);
    const client = new ImapClient(config.host, config.port, { auth: config.auth, useSecureTransport: true });
    
    try {
        await client.connect();
        await client.selectMailbox('INBOX');
        const messages = await client.listMessages('INBOX', '*:*', ['uid', 'flags', 'body[]']);
        
        if (messages.length === 0) {
            await client.close();
            return res.json({ subject: 'No mail yet', body: 'কোডের জন্য অপেক্ষা করা হচ্ছে...' });
        }
        
        const parsed = await simpleParser(messages[messages.length - 1]['body[]']); // একদম লেটেস্ট মেইলটি রিড করার জন্য
        await client.close();
        
        res.json({ subject: parsed.subject, body: parsed.text || parsed.html });
    } catch (err) {
        res.json({ subject: 'Connection Error', body: 'মেইলে লগইন করা যাচ্ছে না! মেইল অথবা অ্যাপ পাসওয়ার্ড ভুল, অথবা IMAP অফ করা।' });
    }
});

app.post('/api/end-session', (req, res) => {
    global.activeSession = null;
    res.json({ success: true });
});

module.exports = app;
