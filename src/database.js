const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '../data');
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

const chatsPath = path.join(__dirname, '../data/chats.json');
const msgsPath = path.join(__dirname, '../data/messages.json');
const promptPath = path.join(__dirname, '../data/prompt_settings.json');

// Inicializar archivos si no existen
if (!fs.existsSync(chatsPath)) fs.writeFileSync(chatsPath, '[]');
if (!fs.existsSync(msgsPath)) fs.writeFileSync(msgsPath, '[]');
if (!fs.existsSync(promptPath)) {
    fs.writeFileSync(promptPath, JSON.stringify({ prompt: "", password: "admin" }, null, 2));
}

function getSettingsFile() {
    try {
        return JSON.parse(fs.readFileSync(promptPath, 'utf8'));
    } catch(e) {
        return { prompt: "", password: "admin" };
    }
}
function saveSettingsFile(data) {
    fs.writeFileSync(promptPath, JSON.stringify(data, null, 2));
}

function getChats() { return JSON.parse(fs.readFileSync(chatsPath, 'utf8')); }
function getMessages() { return JSON.parse(fs.readFileSync(msgsPath, 'utf8')); }
function saveChats(data) { fs.writeFileSync(chatsPath, JSON.stringify(data, null, 2)); }
function saveMessages(data) { fs.writeFileSync(msgsPath, JSON.stringify(data, null, 2)); }

const db = {
    getChat(phone) {
        return getChats().find(c => c.phone === phone);
    },
    createOrUpdateChat(phone, name, state = null) {
        const chats = getChats();
        let chat = chats.find(c => c.phone === phone);
        if (chat) {
            if (name) chat.name = name;
            if (state) chat.state = state;
        } else {
            chat = { 
                id: Date.now().toString(), 
                phone, 
                name: name || 'Desconocido', 
                state: state || 'bot', 
                unread: 0,
                lastActivity: new Date().toISOString()
            };
            chats.push(chat);
        }
        chat.lastActivity = new Date().toISOString();
        saveChats(chats);
        return chat;
    },
    setChatState(phone, state) {
        return this.createOrUpdateChat(phone, null, state);
    },
    markRead(phone) {
        const chats = getChats();
        let chat = chats.find(c => c.phone === phone);
        if (chat) {
            chat.unread = 0;
            saveChats(chats);
        }
    },
    addMessage(phone, sender, text) {
        // sender = 'user' | 'bot' | 'human'
        const chat = this.createOrUpdateChat(phone, null);
        const msgs = getMessages();
        msgs.push({ id: Date.now().toString(), phone, sender, text, timestamp: new Date().toISOString() });
        
        if (sender === 'user') {
            const chats = getChats();
            const c = chats.find(x => x.phone === phone);
            c.unread = (c.unread || 0) + 1;
            c.lastActivity = new Date().toISOString();
            saveChats(chats);
        }
        saveMessages(msgs);
    },
    getMessagesForChat(phone) {
        return getMessages().filter(m => m.phone === phone);
    },
    getAllChats() {
        // Retornar ordenados por actividad reciente
        return getChats().sort((a, b) => new Date(b.lastActivity) - new Date(a.lastActivity));
    },
    getPromptSettings() {
        return getSettingsFile().prompt || "";
    },
    savePromptSettings(promptText) {
        const data = getSettingsFile();
        data.prompt = promptText;
        saveSettingsFile(data);
    },
    getAdminPassword() {
        return getSettingsFile().password || "admin";
    },
    setAdminPassword(pwd) {
        const data = getSettingsFile();
        data.password = pwd;
        saveSettingsFile(data);
    }
};

module.exports = db;
