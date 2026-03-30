const socket = io();

// UI Elements
const txtStatus = document.getElementById('connection-status');
const authPanel = document.getElementById('auth-panel');
const qrContainer = document.getElementById('qr-container');

const tabChats = document.getElementById('tab-chats');
const tabSettings = document.getElementById('tab-settings');
const chatsListContainer = document.getElementById('chats-list');
const settingsPanel = document.getElementById('settings-panel');

const chatArea = document.querySelector('.chat-area');
const chatEmptyState = document.getElementById('chat-empty-state');
const chatView = document.getElementById('chat-view');
const messagesContainer = document.getElementById('messages-container');
const messageInput = document.getElementById('message-input');
const btnSend = document.getElementById('btn-send');
const humanWarning = document.getElementById('human-mode-warning');

// State Tracking
let activeChatPhone = null;
let currentChatMode = 'bot';
let authToken = localStorage.getItem('zentro_token') || null;

// Initialize Lucide Icons
lucide.createIcons();

// --- Sidebar Navigation ---
tabChats.addEventListener('click', () => {
    tabChats.classList.add('active');
    tabSettings.classList.remove('active');
    chatsListContainer.classList.remove('hidden');
    settingsPanel.classList.add('hidden');
});

tabSettings.addEventListener('click', () => {
    tabSettings.classList.add('active');
    tabChats.classList.remove('active');
    settingsPanel.classList.remove('hidden');
    chatsListContainer.classList.add('hidden');
    loadPromptSettings();
});

// --- Socket.IO Connection Events ---
socket.on('status_sync', (data) => {
    document.getElementById('global-bot-toggle').checked = data.isBotEnabled;
    
    txtStatus.className = 'status-badge';
    if (data.status === 'ready') {
        txtStatus.innerHTML = '<span class="pulse-dot"></span> Online';
        txtStatus.classList.add('ready');
        authPanel.classList.add('hidden');
    } else if (data.status === 'qr') {
        txtStatus.innerHTML = '<span class="pulse-dot" style="background:var(--text-muted)"></span> Escaneo Pendiente';
        txtStatus.classList.add('disconnected');
        authPanel.classList.remove('hidden');
        document.getElementById('btn-show-qr').classList.remove('hidden');
    } else {
        txtStatus.innerHTML = `<span class="pulse-dot" style="background:var(--text-muted)"></span> ${data.status.toUpperCase()}`;
        txtStatus.classList.add('disconnected');
        document.getElementById('btn-show-qr').classList.add('hidden');
    }
});

socket.on('qr_data', (qrCodeStr) => {
    qrContainer.innerHTML = '';
    if (typeof QRCode !== 'undefined') {
        const canvas = document.createElement('canvas');
        qrContainer.appendChild(canvas);
        QRCode.toCanvas(canvas, qrCodeStr, {
            width: 250,
            margin: 1,
            color: { dark: '#0f172a', light: '#ffffff' }
        }, function (error) {
            if (error) console.error(error);
        });
    } else {
        qrContainer.innerHTML = '<p style="color:red; font-size:12px">Librería QRCode no encontrada.</p>';
    }
});

socket.on('log', (msg) => {
    console.log(msg);
    if (msg.includes('[IN]') || msg.includes('[OUT]')) {
        loadChats();
        if (activeChatPhone && msg.includes(activeChatPhone)) {
            loadMessages(activeChatPhone);
        }
    }
});

// Notification state
let pendingNotifications = 0;

socket.on('advisor_request', (data) => {
    // Increment notifications
    pendingNotifications++;
    updateBellUI();
    
    // Auto-switch to human mode IF it's the active chat
    if (activeChatPhone === data.phone) {
        currentChatMode = 'human';
        updateChatModeUI();
        loadMessages(activeChatPhone);
    }
    
    loadChats(); // Refresh list to show badge/state
    showToast('📢 Asesor Requerido', `¡El usuario ${data.name} quiere hablar con un asesor!`, 'advisor', data.phone);
});

function updateBellUI() {
    const bell = document.getElementById('notif-bell');
    const badge = document.getElementById('notif-badge');
    
    if (pendingNotifications > 0) {
        bell.classList.add('shaking');
        badge.classList.remove('hidden');
        badge.textContent = pendingNotifications;
    } else {
        bell.classList.remove('shaking');
        badge.classList.add('hidden');
    }
}

function clearNotifications() {
    pendingNotifications = 0;
    updateBellUI();
}

// --- Core API Helpers ---
async function fetchAPI(endpoint, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    
    const res = await fetch(endpoint, { headers, ...options });
    const data = await res.json();
    
    if (res.status === 401) {
        logoutAuth();
        throw new Error('No autorizado');
    }
    return data;
}

// --- Auth Logic ---
function checkAuth() {
    if (authToken) {
        document.getElementById('login-overlay').classList.add('hidden');
        document.getElementById('main-app').classList.remove('hidden');
        loadChats();
    }
}

async function doLogin() {
    const password = document.getElementById('login-pwd').value;
    const btn = event.target;
    btn.textContent = 'Verificando...';
    
    try {
        const res = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password })
        });
        const data = await res.json();
        
        if (data.success) {
            authToken = data.token;
            localStorage.setItem('zentro_token', authToken);
            document.getElementById('login-error').style.display = 'none';
            checkAuth();
        } else {
            document.getElementById('login-error').textContent = data.error;
            document.getElementById('login-error').style.display = 'block';
        }
    } catch (e) {
        document.getElementById('login-error').textContent = 'Error de conexión';
        document.getElementById('login-error').style.display = 'block';
    }
    btn.textContent = 'Ingresar';
}

function logoutAuth() {
    authToken = null;
    localStorage.removeItem('zentro_token');
    document.getElementById('login-pwd').value = '';
    document.getElementById('login-overlay').classList.remove('hidden');
    document.getElementById('main-app').classList.add('hidden');
}

document.getElementById('login-pwd').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') doLogin();
});

// --- UI Toasts ---
function showToast(title, message, type = 'default', phone = null) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    // Play notification sound
    const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
    audio.volume = 0.5;
    audio.play().catch(() => {});

    toast.innerHTML = `
        <div class="toast-icon">
            <i data-lucide="${type === 'advisor' ? 'bell' : 'info'}"></i>
        </div>
        <div class="toast-content">
            <h4>${title}</h4>
            <p>${message}</p>
        </div>
        <button class="toast-close"><i data-lucide="x"></i></button>
    `;

    toast.onclick = () => {
        if (phone) {
            // Find chat data and select it
            fetchAPI('/api/chats').then(chats => {
                const c = chats.find(chat => chat.phone === phone);
                if (c) selectChat(c);
            });
        }
        toast.style.animation = 'toastOut 0.3s forwards';
        setTimeout(() => toast.remove(), 300);
    };

    container.appendChild(toast);
    lucide.createIcons({ nodes: [toast] });

    setTimeout(() => {
        if (toast.parentElement) {
            toast.style.animation = 'toastOut 0.3s forwards';
            setTimeout(() => toast.remove(), 300);
        }
    }, 6000);
}

// --- Chat Loading ---
async function loadChats() {
    const chats = await fetchAPI('/api/chats');
    chatsListContainer.innerHTML = '';
    
    if (chats.length === 0) {
        chatsListContainer.innerHTML = `
            <div style="padding:40px 20px;text-align:center;color:var(--text-muted);">
                <i data-lucide="inbox" style="width:32px;height:32px;opacity:0.5;margin-bottom:12px"></i>
                <p>No hay mensajes todavía</p>
            </div>
        `;
        lucide.createIcons({ nodes: [chatsListContainer] });
        return;
    }
    
    chats.forEach(chat => {
        const div = document.createElement('div');
        div.className = `chat-item fade-in ${activeChatPhone === chat.phone ? 'active' : ''}`;
        div.onclick = () => selectChat(chat);
        
        let dateStr = '';
        if (chat.lastActivity) {
            const date = new Date(chat.lastActivity);
            const isToday = new Date().toDateString() === date.toDateString();
            dateStr = isToday ? date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : date.toLocaleDateString();
        }
        
        const badgeState = chat.state === 'human' ? '<span class="badge human"><i data-lucide="user" style="width:10px;height:10px;"></i> Asesor</span>' : '<span class="badge bot"><i data-lucide="bot" style="width:10px;height:10px;"></i> IA</span>';
        const unread = chat.unread > 0 ? `<span class="dot-unread"></span>` : '';

        // Formatear el número para que no se vea tan crudo
        const displayPhone = chat.phone.startsWith('57') ? `+57 ${chat.phone.slice(2,5)} ${chat.phone.slice(5,8)} ${chat.phone.slice(8)}` : `+${chat.phone}`;

        div.innerHTML = `
            <div class="item-top">
                <span class="item-name">${chat.name || 'Usuario'} ${unread}</span>
                <span class="item-time">${dateStr}</span>
            </div>
            <div class="item-bot" style="margin-top:6px;">
                <span class="item-phone" style="font-family: monospace; letter-spacing: 0.5px; opacity:0.8">${displayPhone}</span>
                ${badgeState}
            </div>
        `;
        chatsListContainer.appendChild(div);
    });
    lucide.createIcons({ nodes: [chatsListContainer] });
}

// --- Chat Interaction ---
async function selectChat(chat) {
    activeChatPhone = chat.phone;
    currentChatMode = chat.state || 'bot';
    
    loadChats();
    
    chatEmptyState.classList.add('hidden');
    chatView.classList.remove('hidden');
    document.getElementById('active-chat-name').textContent = chat.name || 'Usuario';
    
    const formattedHeaderPhone = chat.phone.startsWith('57') ? `+57 ${chat.phone.slice(2,5)} ${chat.phone.slice(5,8)} ${chat.phone.slice(8)}` : `+${chat.phone}`;
    document.getElementById('active-chat-phone').textContent = formattedHeaderPhone;
    
    updateChatModeUI();
    loadMessages(chat.phone);
}

function closeChat() {
    activeChatPhone = null;
    chatView.classList.add('hidden');
    chatEmptyState.classList.remove('hidden');
    loadChats();
}

function updateChatModeUI() {
    const toggle = document.getElementById('chat-mode-toggle');
    toggle.checked = (currentChatMode === 'human');
    
    if (currentChatMode === 'human') {
        document.getElementById('mode-text-human').classList.add('active');
        document.getElementById('mode-text-bot').classList.remove('active');
        humanWarning.classList.remove('hidden');
        messageInput.disabled = false;
        btnSend.disabled = false;
        messageInput.placeholder = "Escribe un mensaje asumiendo el control...";
    } else {
        document.getElementById('mode-text-bot').classList.add('active');
        document.getElementById('mode-text-human').classList.remove('active');
        humanWarning.classList.add('hidden');
        messageInput.disabled = true;
        btnSend.disabled = true;
        messageInput.placeholder = "Bloqueado. La IA está atendiendo...";
        messageInput.value = '';
    }
}

async function toggleChatMode() {
    if (!activeChatPhone) return;
    const isHuman = document.getElementById('chat-mode-toggle').checked;
    const newState = isHuman ? 'human' : 'bot';
    
    if (newState === 'bot') {
        if (!confirm('Reactivar la IA enviará un mensaje automático confirmando el regreso del bot. ¿Estás seguro?')) {
            document.getElementById('chat-mode-toggle').checked = true;
            return;
        }
    }

    currentChatMode = newState;
    await fetchAPI(`/api/chats/${activeChatPhone}/state`, {
        method: 'PUT',
        body: JSON.stringify({ state: newState })
    });
    
    updateChatModeUI();
    loadChats();
    loadMessages(activeChatPhone);
}

// --- Messages Rendering ---
async function loadMessages(phone) {
    const msgs = await fetchAPI(`/api/chats/${phone}/messages`);
    messagesContainer.innerHTML = '';
    
    msgs.forEach(m => {
        const div = document.createElement('div');
        let classes = 'message fade-in ';
        let senderTag = '';
        
        if (m.sender === 'user') {
            classes += 'in';
            senderTag = '<span class="msg-sender user">Usuario Cliente</span>';
        } else if (m.sender === 'bot') {
            classes += 'out bot';
            senderTag = '<span class="msg-sender bot">Inteligencia Artificial</span>';
        } else if (m.sender === 'human') {
            classes += 'out human';
            senderTag = '<span class="msg-sender human">Tu (Asesor)</span>';
        }
        
        div.className = classes;
        const time = new Date(m.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
        const formattedText = String(m.text).replace(/\\n/g, '<br>').replace(/\n/g, '<br>');
        
        div.innerHTML = `${senderTag} <div style="color:var(--text-primary)">${formattedText}</div> <span class="time">${time}</span>`;
        messagesContainer.appendChild(div);
    });
    
    setTimeout(() => { messagesContainer.scrollTop = messagesContainer.scrollHeight; }, 50);
}

// --- Manual Messaging ---
async function sendManualMessage() {
    const text = messageInput.value.trim();
    if (!text || !activeChatPhone) return;
    
    messageInput.value = '';
    btnSend.disabled = true;
    
    try {
        await fetchAPI(`/api/chats/${activeChatPhone}/messages`, {
            method: 'POST',
            body: JSON.stringify({ content: text })
        });
        loadMessages(activeChatPhone);
        loadChats();
    } catch(e) {
        alert('Error al enviar el mensaje');
    }
    
    btnSend.disabled = false;
    messageInput.focus();
}

messageInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { 
        e.preventDefault(); 
        sendManualMessage(); 
    }
});

// --- Settings Operations ---
async function loadPromptSettings() {
    const data = await fetchAPI('/api/settings/prompt');
    document.getElementById('ai-prompt-editor').value = data.prompt;
}

async function savePrompt() {
    const prompt = document.getElementById('ai-prompt-editor').value.trim();
    const btn = event.target.closest('.btn'); // En caso de clickear el icono adentro
    const originalHTML = btn.innerHTML;
    btn.innerHTML = '<i data-lucide="check"></i> Guardado!';
    
    await fetchAPI('/api/settings/prompt', {
        method: 'POST',
        body: JSON.stringify({ prompt })
    });
    
    lucide.createIcons({ nodes: [btn] });
    setTimeout(() => { btn.innerHTML = originalHTML; lucide.createIcons(); }, 2000);
}

document.getElementById('global-bot-toggle').addEventListener('change', (e) => {
    socket.emit('toggle_bot', e.target.checked);
});

function logoutWhatsapp() {
    if(confirm('⚠️ ¿Seguro que deseas cerrar la sesión actual de WhatsApp?\nEl bot se desconectará y tendrás que escanear un nuevo código QR.')) {
        socket.emit('logout_whatsapp');
    }
}

// Polling and Init
setInterval(() => {
    if (!authToken) return;
    loadChats();
    if (activeChatPhone) loadMessages(activeChatPhone);
}, 6000);

checkAuth();
