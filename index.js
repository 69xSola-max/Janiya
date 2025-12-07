const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, downloadMediaMessage, delay } = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const axios = require('axios');
const ytdl = require('ytdl-core');
const express = require('express');
const app = express();
const { botName, ownerNumber, prefix } = require('./config');

const slotEmojis = ["🍇", "🍉", "🍊", "🍎", "🍓", "🍒", "💎"];

// === 24/7 SERVER (RENDER) ===
const PORT = process.env.PORT || 8000;
app.get('/', (req, res) => { res.send('👑 Queen Arundathi Bot is Running!'); });
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('session_auth');
    const { version } = await fetchLatestBaileysVersion();
    
    const sock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        auth: state,
        browser: ["Ubuntu", "Chrome", "20.0.04"]
    });

    // Render එකේදී Pairing Code එක කෙලින්ම යවනවා
    if (!sock.authState.creds.registered) {
        setTimeout(async () => {
            try {
                if (ownerNumber) {
                    const code = await sock.requestPairingCode(ownerNumber);
                    console.log(`\n\n🟢 YOUR PAIRING CODE: ${code?.match(/.{1,4}/g)?.join("-") || code}\n\n`);
                }
            } catch (e) { console.log("⚠️ Pairing Error"); }
        }, 5000);
    }

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'close') {
            if (lastDisconnect.error?.output?.statusCode !== DisconnectReason.loggedOut) startBot();
            else console.log("Session Expired. Restart.");
        } else if (connection === 'open') {
            console.log(`✅ ${botName} IS ONLINE!`);
        }
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('messages.upsert', async (m) => {
        try {
            const msg = m.messages[0];
            if (!msg.message || msg.key.fromMe) return;
            const messageType = Object.keys(msg.message)[0];
            const from = msg.key.remoteJid;

            // Anti-View Once
            if (messageType === 'viewOnceMessageV2' || messageType === 'viewOnceMessage') {
                const viewOnceMsg = msg.message.viewOnceMessageV2?.message || msg.message.viewOnceMessage?.message;
                const type = Object.keys(viewOnceMsg)[0];
                if (type === 'imageMessage' || type === 'videoMessage') {
                    const buffer = await downloadMediaMessage({ key: msg.key, message: viewOnceMsg }, 'buffer', {}, { logger: pino({ level: 'silent' }) });
                    const cap = "🕵️ *Anti-View Once*\nSave කරගන්නා ලදී.";
                    if (type === 'imageMessage') await sock.sendMessage(from, { image: buffer, caption: cap });
                    else if (type === 'videoMessage') await sock.sendMessage(from, { video: buffer, caption: cap });
                    return;
                }
            }

            const text = messageType === 'conversation' ? msg.message.conversation : messageType === 'extendedTextMessage' ? msg.message.extendedTextMessage.text : '';
            if (!text.startsWith(prefix)) return;
            const command = text.slice(1).split(' ')[0].toLowerCase();
            const args = text.split(' ').slice(1).join(' ');

            switch (command) {
                case 'alive': 
                    await sock.sendMessage(from, { 
                        image: { url: "https://ibb.co/xKGZh2MQ" }, 
                        caption: `👋 *${botName} Online!*\n\nCommands බැලීමට *.menu* ගහන්න.` 
                    }, { quoted: msg }); 
                    break;

                case 'menu': 
                    const menuText = `
┏━━━ 👑 *${botName}* ━━━
┃
┃ 📥 *DOWNLOADS*
┃ ├ 🎵 ${prefix}song [Link]
┃ └ 🎬 ${prefix}movie [Name]
┃
┃ 🎮 *GAMES*
┃ └ 🎰 ${prefix}777
┃
┃ ⚙️ *SYSTEM*
┃ ├ 👋 ${prefix}alive
┃ └ 🕵️ Anti-View Once (Auto)
┃
┗━━━━━━━━━━━━━━━━━━━━`;
                    await sock.sendMessage(from, { image: { url: "https://telegra.ph/file/54efddccf41281ad7ec51.jpg" }, caption: menuText }, { quoted: msg }); 
                    break;

                case '777': 
                    const s = slotEmojis[Math.floor(Math.random() * slotEmojis.length)]; 
                    await sock.sendMessage(from, { text: `🎰 ${s} | ${s} | ${s} \n\n${s===slotEmojis[0]?'DINUMA! 🎉':'TRY AGAIN! 💩'}` }, { quoted: msg }); 
                    break;

                case 'song': 
                    if(!args) return sock.sendMessage(from, { text: "Link එක දෙන්න." }, { quoted: msg }); 
                    try { 
                        await sock.sendMessage(from, { text: "⬇️ Downloading..." }, { quoted: msg });
                        let stream = ytdl(args, { filter: 'audioonly', quality: 'highestaudio' }); 
                        const f = `./song.mp3`; 
                        const ws = fs.createWriteStream(f); 
                        stream.pipe(ws); 
                        ws.on('finish', async () => { await sock.sendMessage(from, { audio: fs.readFileSync(f), mimetype: 'audio/mp4', ptt: false }, { quoted: msg }); fs.unlinkSync(f); }); 
                    } catch(e) { await sock.sendMessage(from, { text: "Error!" }, { quoted: msg }); } 
                    break;

                case 'movie': 
                    if(!args) return sock.sendMessage(from, { text: "Name?" }, { quoted: msg }); 
                    try { 
                        const r = await axios.get(`https://yts.mx/api/v2/list_movies.json?query_term=${args}`); 
                        if (r.data.data.movie_count > 0) {
                            const m = r.data.data.movies[0];
                            await sock.sendMessage(from, { image: { url: m.medium_cover_image }, caption: `🎬 *${m.title_long}*\n⭐ ${m.rating}\n🔗 ${m.torrents[0].url}` }, { quoted: msg }); 
                        } else { await sock.sendMessage(from, { text: "Not Found" }, { quoted: msg }); } 
                    } catch(e) { await sock.sendMessage(from, { text: "Error" }, { quoted: msg }); } 
                    break;
            }
        } catch (e) { console.log("Error:", e); }
    });
    return sock;
}
startBot();
