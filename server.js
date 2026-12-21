const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { URL } = require('node:url');

const {
  db,
  initDatabase,
  getSettingsMap,
  hydrateAppointments
} = require('./src/db');
const {
  createSession,
  getSessionAdmin,
  deleteSession,
  authenticateAdmin,
  updateAdminPassword,
  makeSessionCookie,
  clearSessionCookie
} = require('./src/auth');
const {
  timeToMinutes,
  minutesToTime,
  isValidDateStr,
  getBrazilNowInfo,
  getAvailableSlots,
  getCalendarAvailability
} = require('./src/slots');

initDatabase();

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'docs');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Payload muito grande'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function generateBookingCode() {
  for (let i = 0; i < 15; i++) {
    const num = crypto.randomInt(1000, 9999);
    const code = `JOSY-${num}`;
    const exists = db.prepare('SELECT 1 FROM appointments WHERE code = ?').get(code);
    if (!exists) return code;
  }
  return `JOSY-${Date.now().toString().slice(-5)}`;
}

function serveStatic(req, res, pathname) {
  if (pathname === '/favicon.ico') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#2A1E1B"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-family="Georgia,serif" font-size="36" fill="#FAF7F2">J</text></svg>`;
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
    res.end(svg);
    return;
  }
  let filePath;
  if (pathname === '/' || pathname === '/index.html') {
    filePath = path.join(PUBLIC_DIR, 'index.html');
  } else if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html') {
    filePath = path.join(PUBLIC_DIR, 'admin.html');
  } else if (pathname === '/tv' || pathname === '/tv/' || pathname === '/tv.html') {
    filePath = path.join(PUBLIC_DIR, 'tv.html');
  } else {
    const safeRel = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    filePath = path.join(PUBLIC_DIR, safeRel);
  }

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Página não encontrada');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const cacheControl = ext === '.jpg' || ext === '.png' || ext === '.webp'
      ? 'public, max-age=86400'
      : 'no-cache';
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': cacheControl });
    fs.createReadStream(filePath).pipe(res);
  });
}

async function handleApi(req, res, urlObj) {
  const { pathname, searchParams } = urlObj;
  const method = req.method;

  // --- PUBLIC ROUTES ---

  if (method === 'GET' && pathname === '/api/public/bootstrap') {
    const settings = getSettingsMap();
    const services = db
      .prepare('SELECT * FROM services WHERE active = 1 ORDER BY sort_order ASC, id ASC')
      .all();
    const businessHours = db
      .prepare('SELECT * FROM business_hours ORDER BY day_of_week ASC')
      .all();
    return sendJson(res, 200, { settings, services, businessHours });
  }

  if (method === 'GET' && pathname === '/api/public/tv') {
    const settings = getSettingsMap();
    const { todayStr } = getBrazilNowInfo();
    const dateParam = searchParams.get('date') || '';
    const scope = searchParams.get('scope') || settings.tv_scope || 'upcoming';
    const showPending = (searchParams.get('show_pending') || settings.tv_show_pending) !== 'false';

    const statuses = showPending
      ? ['in_progress', 'confirmed', 'pending', 'completed']
      : ['in_progress', 'confirmed', 'completed'];
    const ph = statuses.map(() => '?').join(',');

    let rows;
    if (dateParam && isValidDateStr(dateParam)) {
      rows = db
        .prepare(
          `SELECT * FROM appointments
           WHERE date = ? AND status IN (${ph})
           ORDER BY
             CASE status WHEN 'in_progress' THEN 0 WHEN 'confirmed' THEN 1 WHEN 'pending' THEN 2 ELSE 3 END,
             date ASC, start_time ASC
           LIMIT 80`
        )
        .all(dateParam, ...statuses);
    } else if (scope === 'today') {
      rows = db
        .prepare(
          `SELECT * FROM appointments
           WHERE date = ? AND status IN (${ph})
           ORDER BY
             CASE status WHEN 'in_progress' THEN 0 WHEN 'confirmed' THEN 1 WHEN 'pending' THEN 2 ELSE 3 END,
             start_time ASC
           LIMIT 80`
        )
        .all(todayStr, ...statuses);
    } else {
      rows = db
        .prepare(
          `SELECT * FROM appointments
           WHERE date >= ? AND status IN (${ph})
           ORDER BY
             CASE status WHEN 'in_progress' THEN 0 WHEN 'confirmed' THEN 1 WHEN 'pending' THEN 2 ELSE 3 END,
             date ASC, start_time ASC
           LIMIT 80`
        )
        .all(todayStr, ...statuses);
    }

    const hydrated = hydrateAppointments(rows).map((a) => ({
      id: a.id,
      code: a.code,
      client_name: a.client_name,
      date: a.date,
      start_time: a.start_time,
      end_time: a.end_time,
      total_duration_minutes: a.total_duration_minutes,
      status: a.status,
      services: a.services.map((s) => s.service_name)
    }));

    return sendJson(res, 200, {
      today: todayStr,
      salon: {
        name: settings.salon_name || 'Salão da Josy',
        instagram: settings.salon_instagram || '',
        phone: settings.salon_phone || ''
      },
      tv: {
        theme: settings.tv_theme || 'light',
        density: settings.tv_density || 'compact',
        scope,
        show_pending: showPending,
        rotate_seconds: Math.max(5, Number(settings.tv_rotate_seconds) || 12),
        message: settings.tv_message || ''
      },
      appointments: hydrated
    });
  }

  if (method === 'GET' && pathname === '/api/public/calendar') {
    const days = Number(searchParams.get('days')) || 28;
    const duration = Number(searchParams.get('duration')) || 30;
    const calendar = getCalendarAvailability(days, duration);
    return sendJson(res, 200, { calendar });
  }

  if (method === 'GET' && pathname === '/api/public/slots') {
    const date = searchParams.get('date') || '';
    const duration = Number(searchParams.get('duration')) || 30;
    const excludeId = searchParams.get('excludeId') ? Number(searchParams.get('excludeId')) : null;
    const allowPast = searchParams.get('allowPast') === 'true' && Boolean(getSessionAdmin(req));
    const result = getAvailableSlots(date, duration, {
      excludeAppointmentId: excludeId,
      allowPast
    });
    return sendJson(res, 200, result);
  }

  if (method === 'POST' && pathname === '/api/public/appointments') {
    const body = await readJsonBody(req);
    const clientName = String(body.client_name || '').trim();
    const clientPhone = String(body.client_phone || '').trim();
    const clientPhoneDigits = clientPhone.replace(/\D/g, '');
    const clientEmail = String(body.client_email || '').trim();
    const clientNotes = String(body.client_notes || '').trim();
    const date = String(body.date || '').trim();
    const startTime = String(body.start_time || '').trim();
    const serviceIds = Array.isArray(body.service_ids)
      ? body.service_ids.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)
      : [];

    if (clientName.length < 2) {
      return sendJson(res, 400, { error: 'Informe seu nome completo.' });
    }
    if (clientPhoneDigits.length < 10) {
      return sendJson(res, 400, { error: 'Informe um número de WhatsApp/telefone válido com DDD.' });
    }
    if (!serviceIds.length) {
      return sendJson(res, 400, { error: 'Selecione pelo menos um serviço.' });
    }
    if (!isValidDateStr(date) || timeToMinutes(startTime) === null) {
      return sendJson(res, 400, { error: 'Escolha uma data e um horário válidos.' });
    }

    const placeholders = serviceIds.map(() => '?').join(',');
    const services = db
      .prepare(`SELECT * FROM services WHERE active = 1 AND id IN (${placeholders})`)
      .all(...serviceIds);

    if (services.length !== serviceIds.length) {
      return sendJson(res, 400, { error: 'Um ou mais serviços selecionados não estão disponíveis.' });
    }

    const totalDuration = services.reduce((acc, s) => acc + s.duration_minutes, 0);
    const totalPrice = services.reduce((acc, s) => acc + s.price_cents, 0);
    const endTime = minutesToTime(timeToMinutes(startTime) + totalDuration);

    const availability = getAvailableSlots(date, totalDuration);
    const isSlotFree = availability.open && availability.slots.some((s) => s.start_time === startTime);
    if (!isSlotFree) {
      return sendJson(res, 409, {
        error: 'Este horário acabou de ser reservado ou não comporta a duração total escolhida. Selecione outro horário.'
      });
    }

    const settings = getSettingsMap();
    const initialStatus = settings.require_approval === 'false' ? 'confirmed' : 'pending';
    const code = generateBookingCode();

    const insertRes = db
      .prepare(
        `INSERT INTO appointments (
          code, client_name, client_phone, client_phone_digits, client_email,
          date, start_time, end_time, total_duration_minutes, total_price_cents,
          status, client_notes, admin_notes, source
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'online')`
      )
      .run(
        code,
        clientName,
        clientPhone,
        clientPhoneDigits,
        clientEmail,
        date,
        startTime,
        endTime,
        totalDuration,
        totalPrice,
        initialStatus,
        clientNotes
      );

    const apptId = Number(insertRes.lastInsertRowid);
    const insertItem = db.prepare(
      'INSERT INTO appointment_services (appointment_id, service_id, service_name, duration_minutes, price_cents) VALUES (?, ?, ?, ?, ?)'
    );
    for (const s of services) {
      insertItem.run(apptId, s.id, s.name, s.duration_minutes, s.price_cents);
    }

    const created = hydrateAppointments([
      db.prepare('SELECT * FROM appointments WHERE id = ?').get(apptId)
    ])[0];

    return sendJson(res, 201, { appointment: created });
  }

  if (method === 'GET' && pathname === '/api/public/appointments/lookup') {
    const query = String(searchParams.get('query') || '').trim();
    if (!query) {
      return sendJson(res, 400, { error: 'Informe o código do agendamento ou seu WhatsApp.' });
    }

    const upper = query.toUpperCase();
    const digits = query.replace(/\D/g, '');
    let rows = [];

    if (upper.startsWith('JOSY-')) {
      rows = db
        .prepare('SELECT * FROM appointments WHERE upper(code) = ? ORDER BY date DESC, start_time DESC')
        .all(upper);
    } else if (digits.length >= 8) {
      const suffix = digits.slice(-9);
      rows = db
        .prepare(
          `SELECT * FROM appointments
           WHERE client_phone_digits LIKE ?
           ORDER BY date DESC, start_time DESC LIMIT 15`
        )
        .all(`%${suffix}`);
    } else if (digits.length === 4) {
      rows = db
        .prepare('SELECT * FROM appointments WHERE upper(code) = ? ORDER BY date DESC, start_time DESC')
        .all(`JOSY-${digits}`);
    } else {
      return sendJson(res, 400, {
        error: 'Digite o código (ex.: JOSY-4821) ou seu telefone com DDD.'
      });
    }

    return sendJson(res, 200, { appointments: hydrateAppointments(rows) });
  }

  const cancelMatch = pathname.match(/^\/api\/public\/appointments\/([A-Za-z0-9-]+)\/cancel$/);
  if (method === 'POST' && cancelMatch) {
    const code = cancelMatch[1].toUpperCase();
    const body = await readJsonBody(req);
    const phoneDigits = String(body.phone || '').replace(/\D/g, '');
    const appt = db.prepare('SELECT * FROM appointments WHERE upper(code) = ?').get(code);
    if (!appt) {
      return sendJson(res, 404, { error: 'Agendamento não encontrado.' });
    }
    if (!['pending', 'confirmed'].includes(appt.status)) {
      return sendJson(res, 400, { error: 'Este agendamento não pode mais ser cancelado.' });
    }
    if (phoneDigits.length < 4 || !appt.client_phone_digits.endsWith(phoneDigits.slice(-4))) {
      return sendJson(res, 403, { error: 'Confirme os 4 últimos dígitos do WhatsApp cadastrado.' });
    }

    const reason = String(body.reason || '').trim();
    const nextNotes = reason
      ? [appt.client_notes, `Cancelado pela cliente: ${reason}`].filter(Boolean).join(' | ')
      : appt.client_notes;

    db.prepare(
      `UPDATE appointments SET status = 'cancelled', client_notes = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(nextNotes, appt.id);

    const updated = hydrateAppointments([
      db.prepare('SELECT * FROM appointments WHERE id = ?').get(appt.id)
    ])[0];
    return sendJson(res, 200, { appointment: updated });
  }

  // --- ADMIN AUTH ---

  if (method === 'POST' && pathname === '/api/admin/login') {
    const body = await readJsonBody(req);
    const admin = authenticateAdmin(body.email, body.password);
    if (!admin) {
      return sendJson(res, 401, { error: 'E-mail ou senha inválidos.' });
    }
    const { token } = createSession(admin.id);
    return sendJson(
      res,
      200,
      { admin, token },
      { 'Set-Cookie': makeSessionCookie(token) }
    );
  }

  if (method === 'POST' && pathname === '/api/admin/logout') {
    const admin = getSessionAdmin(req);
    if (admin) deleteSession(admin.token);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie() });
  }

  if (method === 'GET' && pathname === '/api/admin/me') {
    const admin = getSessionAdmin(req);
    if (!admin) return sendJson(res, 200, { authenticated: false });
    return sendJson(res, 200, {
      authenticated: true,
      admin: { id: admin.id, email: admin.email, name: admin.name }
    });
  }

  // --- ADMIN PROTECTED ROUTES ---
  if (pathname.startsWith('/api/admin/')) {
    const admin = getSessionAdmin(req);
    if (!admin) {
      return sendJson(res, 401, { error: 'Sessão expirada. Faça login novamente.' });
    }

    if (method === 'POST' && pathname === '/api/admin/password') {
      const body = await readJsonBody(req);
      const resPwd = updateAdminPassword(admin.id, body.current_password, body.new_password);
      if (!resPwd.ok) return sendJson(res, 400, { error: resPwd.error });
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/admin/overview') {
      const { todayStr } = getBrazilNowInfo();
      const monthPrefix = todayStr.slice(0, 7);

      const pendingCount = db
        .prepare("SELECT COUNT(*) AS c FROM appointments WHERE status = 'pending'")
        .get().c;
      const confirmedTodayCount = db
        .prepare("SELECT COUNT(*) AS c FROM appointments WHERE date = ? AND status IN ('confirmed', 'in_progress')")
        .get(todayStr).c;
      const upcomingConfirmedCount = db
        .prepare("SELECT COUNT(*) AS c FROM appointments WHERE date >= ? AND status IN ('confirmed', 'in_progress')")
        .get(todayStr).c;
      const completedMonthCount = db
        .prepare("SELECT COUNT(*) AS c FROM appointments WHERE date LIKE ? AND status = 'completed'")
        .get(`${monthPrefix}%`).c;
      const revenueMonthCents = db
        .prepare(
          `SELECT COALESCE(SUM(total_price_cents), 0) AS total
           FROM appointments
           WHERE date LIKE ? AND status IN ('confirmed', 'in_progress', 'completed')`
        )
        .get(`${monthPrefix}%`).total;

      const nextPending = hydrateAppointments(
        db
          .prepare(
            `SELECT * FROM appointments
             WHERE status = 'pending'
             ORDER BY date ASC, start_time ASC LIMIT 5`
          )
          .all()
      );

      const nextConfirmed = hydrateAppointments(
        db
          .prepare(
            `SELECT * FROM appointments
             WHERE status IN ('in_progress', 'confirmed') AND date >= ?
             ORDER BY CASE status WHEN 'in_progress' THEN 0 ELSE 1 END, date ASC, start_time ASC LIMIT 6`
          )
          .all(todayStr)
      );

      return sendJson(res, 200, {
        today: todayStr,
        stats: {
          pending_count: pendingCount,
          confirmed_today_count: confirmedTodayCount,
          upcoming_confirmed_count: upcomingConfirmedCount,
          completed_month_count: completedMonthCount,
          revenue_month_cents: revenueMonthCents
        },
        next_pending: nextPending,
        next_confirmed: nextConfirmed
      });
    }

    if (method === 'GET' && pathname === '/api/admin/appointments') {
      const status = searchParams.get('status') || 'all';
      const date = searchParams.get('date') || '';
      const search = (searchParams.get('search') || '').trim().toLowerCase();

      const where = [];
      const params = [];

      if (status && status !== 'all') {
        if (status === 'closed') {
          where.push("status IN ('rejected', 'cancelled')");
        } else {
          where.push('status = ?');
          params.push(status);
        }
      }
      if (date && isValidDateStr(date)) {
        where.push('date = ?');
        params.push(date);
      }
      if (search) {
        const digits = search.replace(/\D/g, '');
        if (digits) {
          where.push('(lower(client_name) LIKE ? OR lower(code) LIKE ? OR client_phone_digits LIKE ?)');
          params.push(`%${search}%`, `%${search}%`, `%${digits}%`);
        } else {
          where.push('(lower(client_name) LIKE ? OR lower(code) LIKE ?)');
          params.push(`%${search}%`, `%${search}%`);
        }
      }

      const sql = `
        SELECT * FROM appointments
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY
          CASE status WHEN 'pending' THEN 0 WHEN 'confirmed' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
          date ASC, start_time ASC
      `;
      const rows = db.prepare(sql).all(...params);
      return sendJson(res, 200, { appointments: hydrateAppointments(rows) });
    }

    if (method === 'POST' && pathname === '/api/admin/appointments') {
      const body = await readJsonBody(req);
      const clientName = String(body.client_name || '').trim();
      const clientPhone = String(body.client_phone || '').trim();
      const clientPhoneDigits = clientPhone.replace(/\D/g, '');
      const clientEmail = String(body.client_email || '').trim();
      const clientNotes = String(body.client_notes || '').trim();
      const adminNotes = String(body.admin_notes || '').trim();
      const date = String(body.date || '').trim();
      const startTime = String(body.start_time || '').trim();
      const status = ['confirmed', 'pending'].includes(body.status) ? body.status : 'confirmed';
      const serviceIds = Array.isArray(body.service_ids)
        ? body.service_ids.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)
        : [];

      if (clientName.length < 2) return sendJson(res, 400, { error: 'Informe o nome da cliente.' });
      if (clientPhoneDigits.length < 8) return sendJson(res, 400, { error: 'Informe um telefone válido.' });
      if (!serviceIds.length) return sendJson(res, 400, { error: 'Selecione pelo menos um serviço.' });
      if (!isValidDateStr(date) || timeToMinutes(startTime) === null) {
        return sendJson(res, 400, { error: 'Data ou horário inválido.' });
      }

      const placeholders = serviceIds.map(() => '?').join(',');
      const services = db
        .prepare(`SELECT * FROM services WHERE id IN (${placeholders})`)
        .all(...serviceIds);
      if (!services.length) return sendJson(res, 400, { error: 'Serviços inválidos.' });

      const totalDuration = services.reduce((acc, s) => acc + s.duration_minutes, 0);
      const totalPrice = services.reduce((acc, s) => acc + s.price_cents, 0);
      const endTime = minutesToTime(timeToMinutes(startTime) + totalDuration);

      if (!body.force) {
        const avail = getAvailableSlots(date, totalDuration, { allowPast: true });
        const fits = avail.open && avail.slots.some((s) => s.start_time === startTime);
        if (!fits) {
          return sendJson(res, 409, {
            error: 'Há conflito de horário ou expediente fechado. Marque "Encaixe manual" se desejar confirmar mesmo assim.'
          });
        }
      }

      const code = generateBookingCode();
      const insertRes = db
        .prepare(
          `INSERT INTO appointments (
            code, client_name, client_phone, client_phone_digits, client_email,
            date, start_time, end_time, total_duration_minutes, total_price_cents,
            status, client_notes, admin_notes, source
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual')`
        )
        .run(
          code,
          clientName,
          clientPhone,
          clientPhoneDigits,
          clientEmail,
          date,
          startTime,
          endTime,
          totalDuration,
          totalPrice,
          status,
          clientNotes,
          adminNotes
        );

      const apptId = Number(insertRes.lastInsertRowid);
      const insertItem = db.prepare(
        'INSERT INTO appointment_services (appointment_id, service_id, service_name, duration_minutes, price_cents) VALUES (?, ?, ?, ?, ?)'
      );
      for (const s of services) {
        insertItem.run(apptId, s.id, s.name, s.duration_minutes, s.price_cents);
      }

      const created = hydrateAppointments([
        db.prepare('SELECT * FROM appointments WHERE id = ?').get(apptId)
      ])[0];
      return sendJson(res, 201, { appointment: created });
    }

    const apptIdMatch = pathname.match(/^\/api\/admin\/appointments\/(\d+)$/);
    if (apptIdMatch) {
      const id = Number(apptIdMatch[1]);
      const existing = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
      if (!existing) return sendJson(res, 404, { error: 'Agendamento não encontrado.' });

      if (method === 'PATCH') {
        const body = await readJsonBody(req);
        const allowedStatuses = ['pending', 'confirmed', 'in_progress', 'completed', 'rejected', 'cancelled'];
        const nextStatus =
          body.status && allowedStatuses.includes(body.status) ? body.status : existing.status;
        const nextDate = body.date && isValidDateStr(body.date) ? body.date : existing.date;
        const nextStart =
          body.start_time && timeToMinutes(body.start_time) !== null
            ? body.start_time
            : existing.start_time;
        const nextEnd = minutesToTime(
          timeToMinutes(nextStart) + existing.total_duration_minutes
        );
        const nextAdminNotes =
          body.admin_notes !== undefined ? String(body.admin_notes).trim() : existing.admin_notes;

        const scheduleChanged = nextDate !== existing.date || nextStart !== existing.start_time;
        const reactivating =
          !['pending', 'confirmed', 'in_progress'].includes(existing.status) &&
          ['pending', 'confirmed', 'in_progress'].includes(nextStatus);

        if ((scheduleChanged || reactivating) && !body.force) {
          const avail = getAvailableSlots(nextDate, existing.total_duration_minutes, {
            excludeAppointmentId: id,
            allowPast: true
          });
          const fits = avail.open && avail.slots.some((s) => s.start_time === nextStart);
          if (!fits) {
            return sendJson(res, 409, {
              error: 'Conflito com outro agendamento ou horário bloqueado nesta data/hora.'
            });
          }
        }

        db.prepare(
          `UPDATE appointments
           SET status = ?, date = ?, start_time = ?, end_time = ?, admin_notes = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(nextStatus, nextDate, nextStart, nextEnd, nextAdminNotes, id);

        const updated = hydrateAppointments([
          db.prepare('SELECT * FROM appointments WHERE id = ?').get(id)
        ])[0];
        return sendJson(res, 200, { appointment: updated });
      }

      if (method === 'DELETE') {
        db.prepare('DELETE FROM appointments WHERE id = ?').run(id);
        return sendJson(res, 200, { ok: true });
      }
    }

    // --- SERVICES MANAGEMENT ---

    if (method === 'GET' && pathname === '/api/admin/services') {
      const services = db.prepare('SELECT * FROM services ORDER BY sort_order ASC, id ASC').all();
      return sendJson(res, 200, { services });
    }

    if (method === 'POST' && pathname === '/api/admin/services') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const category = String(body.category || 'Cabelos').trim();
      const description = String(body.description || '').trim();
      const duration = Math.max(15, Number(body.duration_minutes) || 30);
      const priceCents = Math.max(0, Math.round(Number(body.price_cents) || 0));
      const active = body.active === false ? 0 : 1;

      if (name.length < 2) return sendJson(res, 400, { error: 'Informe o nome do serviço.' });

      const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM services').get().m;
      const resIns = db
        .prepare(
          'INSERT INTO services (name, category, description, duration_minutes, price_cents, active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run(name, category, description, duration, priceCents, active, maxOrder + 1);

      const service = db.prepare('SELECT * FROM services WHERE id = ?').get(Number(resIns.lastInsertRowid));
      return sendJson(res, 201, { service });
    }

    const svcMatch = pathname.match(/^\/api\/admin\/services\/(\d+)$/);
    if (svcMatch) {
      const id = Number(svcMatch[1]);
      const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
      if (!existing) return sendJson(res, 404, { error: 'Serviço não encontrado.' });

      if (method === 'PUT') {
        const body = await readJsonBody(req);
        const name = body.name !== undefined ? String(body.name).trim() : existing.name;
        const category = body.category !== undefined ? String(body.category).trim() : existing.category;
        const description =
          body.description !== undefined ? String(body.description).trim() : existing.description;
        const duration =
          body.duration_minutes !== undefined
            ? Math.max(15, Number(body.duration_minutes) || existing.duration_minutes)
            : existing.duration_minutes;
        const priceCents =
          body.price_cents !== undefined
            ? Math.max(0, Math.round(Number(body.price_cents)))
            : existing.price_cents;
        const active =
          body.active !== undefined ? (body.active ? 1 : 0) : existing.active;

        if (name.length < 2) return sendJson(res, 400, { error: 'Informe o nome do serviço.' });

        db.prepare(
          'UPDATE services SET name = ?, category = ?, description = ?, duration_minutes = ?, price_cents = ?, active = ? WHERE id = ?'
        ).run(name, category, description, duration, priceCents, active, id);

        const service = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
        return sendJson(res, 200, { service });
      }

      if (method === 'DELETE') {
        db.prepare('DELETE FROM services WHERE id = ?').run(id);
        return sendJson(res, 200, { ok: true });
      }
    }

    // --- SCHEDULE & BLOCKS ---

    if (method === 'GET' && pathname === '/api/admin/schedule') {
      const hours = db.prepare('SELECT * FROM business_hours ORDER BY day_of_week ASC').all();
      const blocks = db.prepare('SELECT * FROM blocked_slots ORDER BY date ASC, start_time ASC').all();
      const settings = getSettingsMap();
      return sendJson(res, 200, {
        hours,
        blocks,
        slot_interval_minutes: Number(settings.slot_interval_minutes) || 30
      });
    }

    if (method === 'PUT' && pathname === '/api/admin/schedule/hours') {
      const body = await readJsonBody(req);
      if (Array.isArray(body.hours)) {
        const stmt = db.prepare(
          `UPDATE business_hours
           SET is_open = ?, open_time = ?, close_time = ?, break_start = ?, break_end = ?
           WHERE day_of_week = ?`
        );
        for (const h of body.hours) {
          const dow = Number(h.day_of_week);
          if (dow < 0 || dow > 6) continue;
          stmt.run(
            h.is_open ? 1 : 0,
            h.open_time || '09:00',
            h.close_time || '19:00',
            h.break_start || null,
            h.break_end || null,
            dow
          );
        }
      }
      if (body.slot_interval_minutes) {
        const val = String(Math.max(15, Math.min(60, Number(body.slot_interval_minutes) || 30)));
        db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
          'slot_interval_minutes',
          val
        );
      }
      const hours = db.prepare('SELECT * FROM business_hours ORDER BY day_of_week ASC').all();
      return sendJson(res, 200, { hours });
    }

    if (method === 'POST' && pathname === '/api/admin/schedule/blocks') {
      const body = await readJsonBody(req);
      const date = String(body.date || '').trim();
      const allDay = body.all_day !== false ? 1 : 0;
      const startTime = allDay ? null : String(body.start_time || '').trim();
      const endTime = allDay ? null : String(body.end_time || '').trim();
      const reason = String(body.reason || '').trim();

      if (!isValidDateStr(date)) return sendJson(res, 400, { error: 'Data inválida.' });
      if (!allDay) {
        const s = timeToMinutes(startTime);
        const e = timeToMinutes(endTime);
        if (s === null || e === null || s >= e) {
          return sendJson(res, 400, { error: 'Informe horário inicial e final válidos.' });
        }
      }

      const ins = db
        .prepare(
          'INSERT INTO blocked_slots (date, all_day, start_time, end_time, reason) VALUES (?, ?, ?, ?, ?)'
        )
        .run(date, allDay, startTime, endTime, reason);
      const block = db.prepare('SELECT * FROM blocked_slots WHERE id = ?').get(Number(ins.lastInsertRowid));
      return sendJson(res, 201, { block });
    }

    const blockMatch = pathname.match(/^\/api\/admin\/schedule\/blocks\/(\d+)$/);
    if (method === 'DELETE' && blockMatch) {
      db.prepare('DELETE FROM blocked_slots WHERE id = ?').run(Number(blockMatch[1]));
      return sendJson(res, 200, { ok: true });
    }

    // --- SETTINGS ---

    if (method === 'GET' && pathname === '/api/admin/settings') {
      return sendJson(res, 200, { settings: getSettingsMap() });
    }

    if (method === 'PUT' && pathname === '/api/admin/settings') {
      const body = await readJsonBody(req);
      const allowedKeys = [
        'salon_name',
        'salon_tagline',
        'salon_phone',
        'salon_whatsapp',
        'salon_instagram',
        'salon_address',
        'salon_bio',
        'require_approval',
        'cancellation_policy',
        'tv_theme',
        'tv_density',
        'tv_scope',
        'tv_show_pending',
        'tv_rotate_seconds',
        'tv_message'
      ];
      const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
      for (const k of allowedKeys) {
        if (body[k] !== undefined) {
          stmt.run(k, String(body[k]).trim());
        }
      }
      return sendJson(res, 200, { settings: getSettingsMap() });
    }
  }

  return sendJson(res, 404, { error: 'Rota não encontrada.' });
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (urlObj.pathname.startsWith('/admin/api/')) {
      urlObj.pathname = urlObj.pathname.slice('/admin'.length);
    }
    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
      return;
    }
    const cleanPath =
      urlObj.pathname.startsWith('/admin/') && urlObj.pathname !== '/admin/'
        ? urlObj.pathname.slice('/admin'.length)
        : urlObj.pathname;
    serveStatic(req, res, cleanPath);
  } catch (err) {
    console.error('Request error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || 'Erro interno no servidor.' });
    }
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Salão da Josy rodando em http://localhost:${PORT}`);
});
