# Zentro 🍃 | WhatsApp AI Support Bot

Este es el sistema de soporte automatizado para **Zentro**, una guía digital impulsada por Inteligencia Artificial (Google Gemini) diseñada para interactuar con usuarios de WhatsApp de manera natural, proporcionando información sobre la aplicación y permitiendo la intervención humana cuando sea necesario.

---

## 🚀 Inicio Rápido

### 1. Requisitos Previos
*   **Node.js v18+** instalado.
*   Una cuenta de **Google AI Studio** para obtener una API Key de Gemini.
*   Un teléfono con WhatsApp para escanear el código QR.

### 2. Configuración del Entorno
Crea un archivo `.env` en la raíz del proyecto (basado en `.env.example`) con los siguientes datos:
```env
PORT=3000
GEMINI_API_KEY=tu_api_key_aqui
ADMIN_PASSWORD=admin
```

### 3. Instalación
Abre una terminal en la carpeta del proyecto y ejecuta:
```bash
npm install
```

### 4. Lanzamiento
Inicia el servidor:
```bash
npm run start
```
El panel administrativo estará disponible en: `http://localhost:3000`

---

## 🛠️ Configuración del Bot (Paso a Paso)

### 🟢 Paso 1: Conectar WhatsApp
1.  Ingresa al Dashboard con la contraseña configurada (por defecto: `admin`).
2.  Si el bot no está conectado, verás un botón de **QR** en la barra lateral o un aviso central.
3.  Abre WhatsApp en tu teléfono > **Dispositivos vinculados** > **Vincular un dispositivo**.
4.  Escanea el código QR que aparece en el Dashboard. Una vez que diga "Online", el bot ya podrá recibir mensajes.

### 🧠 Paso 2: Configurar el "Cerebro" (Prompt)
El bot no sabe nada por defecto. Debes darle su "personalidad" y conocimientos:
1.  En el Dashboard, ve a la pestaña **"Cerebro de IA"**.
2.  En el editor de texto, escribe las instrucciones. 
    *   *Ejemplo:* "Eres el asistente oficial de Zentro. Tu objetivo es explicar que somos una app de turismo en La Mesa, Cundinamarca. No agendes citas, dile a los usuarios que descarguen la app en la Play Store."
3.  Haz clic en **"Guardar Cambios"**. La IA aplicará estas reglas inmediatamente a todos los nuevos mensajes.

---

## 👩‍💻 Uso del Dashboard Administrativo

### Gestionar Conversaciones
*   **Lista de Chats:** A la izquierda verás todas las personas que le escriben al bot, ordenadas por actividad reciente.
*   **Modo IA vs Asesor:** Cada chat tiene un interruptor en la parte superior derecha.
    *   **IA Automática (Verde):** El bot responde solo usando Gemini.
    *   **Asesor (Amarillo):** El bot se silencia para ese usuario. Tú puedes escribir manualmente en el cuadro de texto inferior y presionar Enter para responder.

### Notificaciones de Ayuda
Si un usuario escribe palabras como **"asesor"** o **"humano"**, el bot automáticamente:
1.  Pausa sus respuestas automáticas (cambia a modo Asesor).
2.  Dispara una **Alerta Sonora** y una notificación visual en tu Dashboard para que sepas que alguien requiere atención humana.

### Seguridad y Restricciones
*   El bot es inteligente: **ignora grupos** y **mensajes de estado (estados de WhatsApp)** para evitar spam.
*   Para probar el bot mientras está "Apagado Globalmente", puedes escribirle **"activar modo pruebas"** desde tu WhatsApp personal.

---

## ☁️ Despliegue (Railway)

Para subirlo a producción:
1.  Sube el código a un repositorio de GitHub.
2.  En Railway, crea un nuevo proyecto desde ese repo.
3.  **IMPORTANTE:** Agrega un **Volume** en la configuración de la base de datos de Railway apuntando a la carpeta `/data`. Esto evitará que tus chats y el prompt se borren cada vez que reinicies el servidor.
4.  Configura las variables de entorno (`GEMINI_API_KEY`, etc.) en la pestaña **Variables** de Railway.

---

*Desarrollado para Zentro - Soporte Digital Inteligente.*
