const fs = require('fs');
const path = require('path');
const { Location } = require('whatsapp-web.js');
const SessionManager = require('./sessionManager');
const GeminiService = require('./geminiService');
const db = require('./database');

// Lista de teléfonos en modo prueba
const testPhones = new Set();
let globalSettings = { isBotEnabled: true };
let ioSocket = null;

const formatPhoneNumber = (phone) => {
    if (!phone) return phone;
    let num = String(phone).split('@')[0].replace(/\D/g, '');
    if (num.length === 10) num = '57' + num;
    return num;
};

const sendLogToDashboard = (phone, msg, way) => {
    if (ioSocket) {
        ioSocket.emit('log', `[${way}] ${formatPhoneNumber(phone)}: ${msg}`);
    }
};

const BotController = {
    setSocket(io) {
        ioSocket = io;
    },

    setGlobalSettings(settings) {
        globalSettings = settings;
    },

    async reply(msg, text) {
        try {
            const chat = await msg.getChat();
            await chat.sendStateTyping();
            await new Promise(resolve => setTimeout(resolve, 800));

            await msg.client.sendMessage(msg.from, text);
            const phone = formatPhoneNumber(msg.from);
            
            // Guardar en BD
            db.addMessage(phone, 'bot', text);
            sendLogToDashboard(msg.from, text, 'OUT');
        } catch (e) {
            console.error('Error al responder:', e);
        }
    },

    async handleMessage(client, msg) {
        const phone = formatPhoneNumber(msg.from);
        const text = (msg.body || '').trim();
        const lowerText = text.toLowerCase();

        // Contact name getter para mejor DB entry
        let contactName = 'Desconocido';
        try {
            const contact = await msg.getContact();
            contactName = contact.pushname || contact.name || contact.shortName || 'Desconocido';
        } catch(e) {}

        // Guardar mensaje entrante
        db.createOrUpdateChat(phone, contactName); // actualiza nombre y ultima actividad
        db.addMessage(phone, 'user', text);
        sendLogToDashboard(msg.from, text, 'IN');

        // ==== COMANDOS GLOBALES DE PRUEBA ====
        if (lowerText === 'activar modo pruebas') {
            testPhones.add(phone);
            await this.reply(msg, '🛠️ Modo de pruebas activado para tu número. Responderé aunque el bot esté apagado globalmente.');
            return;
        }

        if (lowerText === 'desactivar modo pruebas') {
            testPhones.delete(phone);
            await this.reply(msg, '🛑 Modo de pruebas desactivado.');
            return;
        }

        // Si el bot está apagado globalmente y este número NO está en pruebas, ignorar
        if (!globalSettings.isBotEnabled && !testPhones.has(phone)) {
            console.log(`[BOT] Ignorando mensaje, bot global apagado. Tel: ${phone}`);
            return;
        }
        
        // Handoff logic: Verificar si el chat está asignado a un HUMANO
        const chatData = db.getChat(phone);
        if (chatData && chatData.state === 'human') {
            console.log(`[BOT] Chat ${phone} está en modo humano. Ignorando mensaje...`);
            // Si el cliente pide explícitamente volver al bot, lo regresamos
            if (lowerText === 'volver al bot' || lowerText === 'reanudar bot') {
                db.setChatState(phone, 'bot');
                await this.reply(msg, '🤖 El asistente virtual ha sido reanudado. ¿En qué te puedo ayudar? Escribe "Menu" para ver las opciones.');
            }
            return; // No procesar automatizaciones si está en modo humano
        }

        // Handoff manual provocado por el cliente
        if (lowerText.includes('asesor') || lowerText.includes('humano')) {
            db.setChatState(phone, 'human');
            await this.reply(msg, '👩‍💻 He pausado mis respuestas automáticas. Un humano de nuestro equipo se pondrá en contacto contigo pronto.');
            
            // Alertar al Dashboard
            if (ioSocket) {
                ioSocket.emit('advisor_request', { phone, name: contactName });
            }
            return;
        }

        // ==== MANEJO DE SESIÓN Y MÁQUINA DE ESTADOS ====
        let session = SessionManager.getSession(phone);

        // Notificar que la IA está procesando (Escribiendo...)
        try { await msg.getChat().then(chat => chat.sendStateTyping()); } catch(e){}

        // Enviar todo directo a Gemini
        console.log(`[IA] Delegando a Gemini la pregunta de ${phone}: "${text}"`);
        const aiResponse = await GeminiService.chat(phone, text);
        
        await this.reply(msg, aiResponse);
    }
};

module.exports = BotController;
