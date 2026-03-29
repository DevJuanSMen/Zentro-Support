const sessions = new Map();

// TTL de 30 minutos (1800000 ms)
const SESSION_TTL = 30 * 60 * 1000;

class SessionManager {
    static getSession(phone) {
        if (!sessions.has(phone)) {
            sessions.set(phone, {
                state: 'MAIN_MENU',
                data: {},
                lastInteraction: Date.now()
            });
        }
        
        const session = sessions.get(phone);
        session.lastInteraction = Date.now();
        return session;
    }

    static setState(phone, state, data = null) {
        const session = this.getSession(phone);
        session.state = state;
        if (data) {
            session.data = { ...session.data, ...data };
        }
    }

    static clearSession(phone) {
        if (sessions.has(phone)) {
            const session = sessions.get(phone);
            session.state = 'MAIN_MENU';
            session.data = {};
            session.lastInteraction = Date.now();
        }
    }

    static getAllSessions() {
        return Object.fromEntries(sessions);
    }
}

// Cleanup interval para borrar sesiones viejas (ejecutar cada 5 minutos)
setInterval(() => {
    const now = Date.now();
    for (const [phone, session] of sessions.entries()) {
        if (now - session.lastInteraction > SESSION_TTL) {
            sessions.delete(phone);
        }
    }
}, 5 * 60 * 1000);

module.exports = SessionManager;
