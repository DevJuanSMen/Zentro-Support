require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcodeTerminal = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const botController = require('./botController');
const db = require('./database');

app.use(express.static(path.join(__dirname, '../public')));
app.use(express.json());

// Evitar que errores internos de Puppeteer o WWebJS crasheen el servidor
process.on('uncaughtException', (err) => {
    console.error('[Anti-Crash] Excepción no capturada:', err.message);
});
process.on('unhandledRejection', (reason, promise) => {
    console.error('[Anti-Crash] Promesa rechazada no manejada:', reason);
});

// Auth Middleware
app.post('/api/login', (req, res) => {
    const { password } = req.body;
    if (password === db.getAdminPassword()) {
        res.json({ success: true, token: 'secret-zentro-token-' + password });
    } else {
        res.status(401).json({ error: 'Contraseña incorrecta' });
    }
});

const authMiddleware = (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'No autorizado' });
    
    // Simplest validation for MVP
    const pwd = db.getAdminPassword();
    if (authHeader === 'Bearer secret-zentro-token-' + pwd) {
        next();
    } else {
        res.status(401).json({ error: 'Token inválido' });
    }
};

// Rutas protegidas
app.use('/api', (req, res, next) => {
    // En app.use('/api'), req.path se vuelve relativo (ej. '/login')
    if (req.path === '/login' || req.path === '/registrations') return next();
    authMiddleware(req, res, next);
});

// Leer configuración global (settings.json)
let globalSettings = { isBotEnabled: true };
const settingsPath = path.join(__dirname, '../data/settings.json');

const loadSettings = () => {
    try {
        if (fs.existsSync(settingsPath)) {
            globalSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
        }
    } catch (e) {
        console.error('Error cargando settings:', e);
    }
};

const saveSettings = () => {
    try {
        fs.writeFileSync(settingsPath, JSON.stringify(globalSettings, null, 2));
    } catch (e) {
        console.error('Error guardando settings:', e);
    }
};

loadSettings();
botController.setGlobalSettings(globalSettings);

const port = process.env.PORT || 3000;
const SESSION_PATH = './data'; // Centralizamos todo en data/ para usar un solo Volumen en Railway

// WhatsApp Client Setup (Protegido usando las lecciones de la IPS)
const client = new Client({
    authStrategy: new LocalAuth({
        clientId: "zentro-session",
        dataPath: SESSION_PATH
    }),
    puppeteer: {
        headless: true,
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--no-zygote',
            '--single-process',
        ]
    }
});

let whatsappStatus = 'disconnected'; // disconnected, qr, connecting, ready, error
let currentQr = null;

botController.setSocket(io); // Para emitir logs al frontend

client.on('qr', (qr) => {
    console.log('QR RECIBIDO - Revisa el Dashboard web para escanear.');
    
    whatsappStatus = 'qr';
    currentQr = qr;
    io.emit('status_sync', { status: whatsappStatus, isBotEnabled: globalSettings.isBotEnabled });
    io.emit('qr_data', qr);
});

client.on('ready', () => {
    console.log('¡WhatsApp Client está listo!');
    whatsappStatus = 'ready';
    currentQr = null;
    io.emit('status_sync', { status: whatsappStatus, isBotEnabled: globalSettings.isBotEnabled });
});

client.on('authenticated', () => {
    console.log('WhatsApp Autenticado exitosamente');
    whatsappStatus = 'connecting';
    io.emit('status_sync', { status: whatsappStatus, isBotEnabled: globalSettings.isBotEnabled });
});

client.on('auth_failure', msg => {
    console.error('Fallo de autenticación', msg);
    whatsappStatus = 'disconnected';
    io.emit('status_sync', { status: whatsappStatus, isBotEnabled: globalSettings.isBotEnabled });
});

// Marca de tiempo de inicio del servidor para IGNORAR mensajes anteriores (Caché)
const serverStartTime = Math.floor(Date.now() / 1000);

client.on('message', async msg => {
    // 1. Ignorar mensajes viejos que quedaron en caché
    if (msg.timestamp < serverStartTime) {
        console.log(`[BOT] Ignorando mensaje antiguo de ${msg.from}`);
        return;
    }

    // 2. Ignorar estados (status@broadcast)
    if (msg.isStatus || msg.from === 'status@broadcast' || msg.id?.remote === 'status@broadcast') {
        return;
    }

    // 3. Ignorar grupos (@g.us)
    if (msg.from.includes('@g.us')) {
        return;
    }

    // Procesar mensaje
    await botController.handleMessage(client, msg);
});

// Inicializar cliente
const initializeClient = async () => {
    try {
        whatsappStatus = 'connecting';
        io.emit('status_sync', { status: whatsappStatus, isBotEnabled: globalSettings.isBotEnabled });
        console.log("Iniciando cliente WhatsApp...");
        await client.initialize();
    } catch (err) {
        console.error('Error inicializando cliente:', err);
        whatsappStatus = 'error';
        io.emit('status_sync', { status: whatsappStatus, isBotEnabled: globalSettings.isBotEnabled });
    }
};

initializeClient();

// Socket.io eventos para el Dashboard (Frontend)
io.on('connection', (socket) => {
    console.log('Cliente web conectado al dashboard');

    // Socket.io Admin Authenticated Area (we trust local socket connection for UI state but could verify)
    socket.emit('status_sync', { status: whatsappStatus, isBotEnabled: globalSettings.isBotEnabled });
    if (currentQr && whatsappStatus === 'qr') {
        socket.emit('qr_data', currentQr);
    }

    // Toggle bot
    socket.on('toggle_bot', (enabled) => {
        globalSettings.isBotEnabled = enabled;
        saveSettings();
        botController.setGlobalSettings(globalSettings);
        io.emit('status_sync', { status: whatsappStatus, isBotEnabled: globalSettings.isBotEnabled });
        
        io.emit('log', `Bot global: ${enabled ? 'ACTIVADO' : 'DESACTIVADO'}`);
    });

    // Logout / Reset session
    socket.on('logout_whatsapp', async () => {
        console.log('Solicitud de cierre de sesión WhatsApp');
        io.emit('log', 'Cerrando sesión de WhatsApp...');
        try {
            whatsappStatus = 'disconnected';
            io.emit('status_sync', { status: whatsappStatus, isBotEnabled: globalSettings.isBotEnabled });
            await client.logout();
            
            // Reiniciar cliente después de un logout
            setTimeout(() => {
                initializeClient();
            }, 3000);
        } catch (error) {
            console.error('Error en logout:', error);
            io.emit('log', '⚠️ Error al intentar cerrar sesión: ' + error.message);
        }
    });

    socket.on('restart_server', () => {
        console.log('Soft restart solicitado desde dashboard');
        io.emit('log', 'Reiniciando procesos...');
        process.exit(0); // nodemon o PM2 lo volverán a levantar
    });
});

// Minimal API
app.get('/status', (req, res) => res.json({ status: whatsappStatus, botEnabled: globalSettings.isBotEnabled }));

app.get('/api/registrations', (req, res) => {
    try {
        const regsPath = path.join(__dirname, '../data/registrations.json');
        if (fs.existsSync(regsPath)) {
            const data = JSON.parse(fs.readFileSync(regsPath, 'utf8'));
            res.json(data);
        } else {
            res.json([]);
        }
    } catch (e) {
        res.status(500).json({ error: 'Error leyendo registros' });
    }
});

// Admin Dashboard APIs
app.get('/api/chats', (req, res) => {
    res.json(db.getAllChats());
});

// Helper robusto para enviar mensajes evitando el bug "No LID for user"
const sendMessageSafe = async (phone, content) => {
    try {
        if (!client || !client.info) throw new Error('Cliente WhatsApp no disponible');
        
        // Limpiar el número para evitar fallos de formato
        const cleanPhone = phone.split('@')[0].replace(/\D/g, '');
        const chatId = cleanPhone.includes('@') ? cleanPhone : `${cleanPhone}@c.us`;

        // 1. Intentar buscar en la caché de chats activos
        const chats = await client.getChats();
        const wpChat = chats.find(c => c.id._serialized === chatId || c.id.user === cleanPhone);
        
        if (wpChat) {
            return await wpChat.sendMessage(content);
        } else {
            // 2. Si no está en caché, intentar "despertar" el contacto antes de enviar
            try {
                await client.getContactById(chatId);
            } catch(e) {}
            
            // 3. Enviar mensaje directo
            return await client.sendMessage(chatId, content);
        }
    } catch (err) {
        console.error(`[sendMessageSafe] Fallo crítico enviando a ${phone}:`, err.message);
        // No re-lanzamos para evitar que el proceso explote, el API capturará el error si es síncrono
        return null;
    }
};

app.get('/api/chats/:phone/messages', (req, res) => {
    const { phone } = req.params;
    db.markRead(phone);
    res.json(db.getMessagesForChat(phone));
});

app.put('/api/chats/:phone/state', async (req, res) => {
    const { phone } = req.params;
    const { state } = req.body;
    const chat = db.setChatState(phone, state);
    
    if (state === 'bot') {
        const resetMsg = '🤖 El asistente virtual ha sido reanudado. ¿En qué más te puedo ayudar?';
        sendMessageSafe(phone, resetMsg).catch(e => console.error('Error enviando mensaje de reanudacion:', e.message));
        db.addMessage(phone, 'bot', resetMsg);
        io.emit('log', `[OUT] ${phone}: ${resetMsg}`);
    }
    
    res.json(chat);
});

// Enviar mensaje manual desde el Dashboard
app.post('/api/chats/:phone/messages', async (req, res) => {
    const { phone } = req.params;
    const { content } = req.body;
    if (!content) return res.status(400).json({ error: 'Contenido vacio' });

    try {
        await sendMessageSafe(phone, content);
        db.addMessage(phone, 'human', content); // Guardamos como 'human' porque viene del dashboard
        io.emit('log', `[OUT] ADMIN -> ${phone}: ${content}`);
        res.json({ success: true, timestamp: Date.now() });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/chats/:phone/send', async (req, res) => {
    const { phone } = req.params;
    const { text } = req.body;
    if (!text || !text.trim()) return res.status(400).json({ error: 'Text required' });
    
    try {
        await sendMessageSafe(phone, text);
        db.addMessage(phone, 'human', text);
        db.setChatState(phone, 'human');
        io.emit('log', `[OUT_HUMAN] ${phone}: ${text}`);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.get('/api/settings/prompt', (req, res) => {
    res.json({ prompt: db.getPromptSettings() });
});

app.post('/api/settings/prompt', (req, res) => {
    const { prompt } = req.body;
    if (prompt) db.savePromptSettings(prompt);
    res.json({ success: true, prompt: db.getPromptSettings() });
});

server.listen(port, () => {
    console.log(`Server listening on port ${port}`);
    console.log(`Dashboard available at http://localhost:${port}`);
});
