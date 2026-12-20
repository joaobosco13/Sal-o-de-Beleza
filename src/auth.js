const crypto = require('node:crypto');
const { db, verifyPassword, hashPassword } = require('./db');

const SESSION_COOKIE = 'josy_session';
const SESSION_DAYS = 7;

function parseCookies(cookieHeader = '') {
  const result = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function createSession(adminId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token, admin_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    adminId,
    expiresAt
  );
  return { token, expiresAt };
}

function getSessionAdmin(req) {
  let token = null;
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    const cookies = parseCookies(req.headers.cookie || '');
    token = cookies[SESSION_COOKIE];
  }
  if (!token) return null;

  const row = db
    .prepare(
      `SELECT s.token, s.expires_at, u.id, u.email, u.name
       FROM sessions s
       JOIN admin_users u ON u.id = s.admin_id
       WHERE s.token = ?`
    )
    .get(token);

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, token: row.token };
}

function deleteSession(token) {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function authenticateAdmin(email, password) {
  const normalized = String(email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM admin_users WHERE lower(email) = ?').get(normalized);
  if (!user) return null;
  if (!verifyPassword(String(password || ''), user.password_hash)) return null;
  return { id: user.id, email: user.email, name: user.name };
}

function updateAdminPassword(adminId, currentPassword, newPassword) {
  const user = db.prepare('SELECT * FROM admin_users WHERE id = ?').get(adminId);
  if (!user) return { ok: false, error: 'Usuária não encontrada.' };
  if (!verifyPassword(String(currentPassword || ''), user.password_hash)) {
    return { ok: false, error: 'A senha atual informada está incorreta.' };
  }
  if (!newPassword || String(newPassword).length < 6) {
    return { ok: false, error: 'A nova senha deve ter pelo menos 6 caracteres.' };
  }
  db.prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?').run(
    hashPassword(String(newPassword)),
    adminId
  );
  return { ok: true };
}

function makeSessionCookie(token) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}`;
}

function clearSessionCookie() {
  return `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
}

module.exports = {
  SESSION_COOKIE,
  createSession,
  getSessionAdmin,
  deleteSession,
  authenticateAdmin,
  updateAdminPassword,
  makeSessionCookie,
  clearSessionCookie
};
