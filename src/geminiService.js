const { GoogleGenerativeAI } = require("@google/generative-ai");
const fs = require('fs');
const path = require('path');

// Inicializar la API de Gemini
let genAI = null;
let model = null;

const initGemini = () => {
    if (!process.env.GEMINI_API_KEY) {
        console.warn('GEMINI_API_KEY no está configurada, la IA no funcionará.');
        return;
    }
    
    try {
        genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        // El proyecto de Google actual está en la generación 2.5
        model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    } catch (e) {
        console.error('Error al inicializar Gemini:', e);
    }
};

const db = require('./database');

const getZentroContext = () => {
    return db.getPromptSettings();
};

// Historial de chats en memoria (muy simple, MVP)
const chatHistories = new Map();
const MAX_HISTORY_LENGTH = 10;

class GeminiService {
    static async chat(phone, message) {
        if (!model) {
            initGemini();
            if (!model) return "Servicio de IA temporalmente inactivo. Por favor, usa el menú con números.";
        }

        try {
            // Obtener o inicializar historial
            let history = chatHistories.get(phone) || [];
            
            // Si es la primera vez, el primer mensaje en el historial DEBE ser del usuario (regla de Gemini API multi-turno limit)
            const ctxModel = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

            // Construir un prompt robusto (Zero-Shot)
            const prompt = `INSTRUCCIONES DEL SISTEMA:\n${getZentroContext()}\n\nMENSAJE DEL USUARIO:\n${message}`;

            // Enviar mensaje
            const result = await ctxModel.generateContent(prompt);
            const responseText = result.response.text();
            
            return responseText;
        } catch (error) {
            console.error('Error en GeminiService:', error);
            // Fallback suave
            return "Lo siento, tuve un problema procesando tu pregunta. Por favor, intenta usar las opciones numeradas del menú principal enviando 'Menu'.";
        }
    }
}

module.exports = GeminiService;
