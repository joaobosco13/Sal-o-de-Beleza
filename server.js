const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { URL } = require('node:url');

const {
  db,
  DEFAULT_ADMIN_EMAIL,
  ensureSeeded,
  getSettings,
  getAdminEmails,
  syncTvEntry,
  verifyBearerUser,
  verifyAdminUser
} = require('./src/firestore');
const {
  timeToMinutes,
  minutesToTime,
  isValidDateStr,
  getBrazilNowInfo,
  getAvailableSlots,
  getCalendarAvailability
} = require('./src/slots');

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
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

const ALLOWED_CORS_ORIGINS = new Set([
  'https://joaobosco13.github.io',
  'http://localhost:8080',
  'http://localhost:3000'
]);

function getCorsHeaders(req) {
  const origin = req?.headers?.origin || '';
  if (!ALLOWED_CORS_ORIGINS.has(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin'
  };
}

function sendJson(res, statusCode, payload, req = null) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...(req ? getCorsHeaders(req) : {})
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

async function generateBookingCode() {
  for (let i = 0; i < 10; i++) {
    const code = `JOSY-${crypto.randomInt(1000, 9999)}`;
    const snap = await db.collection('appointments').where('code', '==', code).limit(1).get();
    if (snap.empty) return code;
  }
  return `JOSY-${Date.now().toString().slice(-5)}`;
}

function serveStatic(req, res, pathname) {
  if (pathname === '/favicon.ico') {
    const svgPath = path.join(PUBLIC_DIR, 'favicon.svg');
    if (fs.existsSync(svgPath)) {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
      fs.createReadStream(svgPath).pipe(res);
      return;
    }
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
    const cacheControl =
      ext === '.jpg' || ext === '.png' || ext === '.webp' || ext === '.svg'
        ? 'public, max-age=86400'
        : 'no-cache';
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': cacheControl });
    fs.createReadStream(filePath).pipe(res);
  });
}

async function handleApi(req, res, urlObj) {
  const { pathname, searchParams } = urlObj;
  const method = req.method;

  await ensureSeeded();

  // --- PUBLIC ROUTES ---

  if (method === 'GET' && pathname === '/api/public/bootstrap') {
    const [settings, servicesSnap, hoursSnap] = await Promise.all([
      getSettings(),
      db.collection('services').where('active', '==', true).get(),
      db.collection('business_hours').get()
    ]);

    const services = servicesSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    const businessHours = hoursSnap.docs
      .map((d) => d.data())
      .sort((a, b) => a.day_of_week - b.day_of_week);

    return sendJson(res, 200, { settings, services, businessHours });
  }

  if (method === 'GET' && pathname === '/api/public/tv') {
    const settings = await getSettings();
    const { todayStr } = getBrazilNowInfo();
    const dateParam = searchParams.get('date') || '';
    const scope = searchParams.get('scope') || settings.tv_scope || 'upcoming';
    const showPending =
      searchParams.get('show_pending') !== null
        ? searchParams.get('show_pending') !== 'false'
        : settings.tv_show_pending !== false;

    const allowedStatuses = showPending
      ? ['in_progress', 'confirmed', 'pending', 'completed']
      : ['in_progress', 'confirmed', 'completed'];

    const snap = await db.collection('tv_entries').get();
    const order = { in_progress: 0, confirmed: 1, pending: 2, completed: 3 };

    const appointments = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((a) => {
        if (!allowedStatuses.includes(a.status)) return false;
        if (dateParam && isValidDateStr(dateParam)) return a.date === dateParam;
        if (scope === 'today') return a.date === todayStr;
        return a.date >= todayStr;
      })
      .sort(
        (a, b) =>
          (order[a.status] ?? 9) - (order[b.status] ?? 9) ||
          (a.date + a.start_time).localeCompare(b.date + b.start_time)
      )
      .slice(0, 80);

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
      appointments
    });
  }

  if (method === 'GET' && pathname === '/api/public/calendar') {
    const days = Number(searchParams.get('days')) || 21;
    const duration = Number(searchParams.get('duration')) || 30;
    const calendar = await getCalendarAvailability(days, duration);
    return sendJson(res, 200, { calendar });
  }

  if (method === 'GET' && pathname === '/api/public/slots') {
    const date = searchParams.get('date') || '';
    const duration = Number(searchParams.get('duration')) || 30;
    const excludeId = searchParams.get('excludeId') || null;
    const result = await getAvailableSlots(date, duration, {
      excludeAppointmentId: excludeId
    });
    return sendJson(res, 200, result);
  }

  // --- AUTHENTICATED CLIENT ROUTES ---

  function parseBirthDate(raw) {
    const str = String(raw || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
    const [y, m, d] = str.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
      dt.getUTCFullYear() !== y ||
      dt.getUTCMonth() + 1 !== m ||
      dt.getUTCDate() !== d
    ) {
      return null;
    }
    const { todayStr } = getBrazilNowInfo();
    if (y < 1900 || str > todayStr) return null;
    return { birth_date: str, birth_month: m, birth_day: d };
  }

  function computeBirthdayMeta(birthDate, todayStr) {
    if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      return { is_birthday_today: false, is_birthday_month: false, days_until_birthday: 999 };
    }
    const [ty, tm, td] = todayStr.split('-').map(Number);
    const [, bm, bd] = birthDate.split('-').map(Number);
    const todayUtc = Date.UTC(ty, tm - 1, td);
    let nextUtc = Date.UTC(ty, bm - 1, bd);
    if (nextUtc < todayUtc) {
      nextUtc = Date.UTC(ty + 1, bm - 1, bd);
    }
    const days = Math.round((nextUtc - todayUtc) / 86400000);
    return {
      is_birthday_today: bm === tm && bd === td,
      is_birthday_month: bm === tm,
      days_until_birthday: days
    };
  }

  async function upsertClientProfile(user, { name, phone, birth_date, appointmentDate = null } = {}) {
    const ref = db.collection('clients').doc(user.uid);
    const snap = await ref.get();
    const existing = snap.exists ? snap.data() : {};
    const nowIso = new Date().toISOString();
    const cleanPhone = String(phone || existing.phone || '').trim();
    const cleanDigits = cleanPhone.replace(/\D/g, '');
    const parsedBirth = birth_date ? parseBirthDate(birth_date) : null;
    const fallbackName = user.email ? user.email.split('@')[0] : 'Cliente';

    const record = {
      uid: user.uid,
      name: String(name || existing.name || user.name || fallbackName).trim(),
      email: user.email || existing.email || '',
      photo_url: user.picture || existing.photo_url || '',
      phone: cleanPhone,
      phone_digits: cleanDigits,
      birth_date: parsedBirth ? parsedBirth.birth_date : existing.birth_date || '',
      birth_month: parsedBirth ? parsedBirth.birth_month : existing.birth_month || 0,
      birth_day: parsedBirth ? parsedBirth.birth_day : existing.birth_day || 0,
      appointments_count: appointmentDate
        ? (Number(existing.appointments_count) || 0) + 1
        : Number(existing.appointments_count) || 0,
      last_appointment_date: appointmentDate || existing.last_appointment_date || '',
      source: existing.source || 'google',
      created_at: existing.created_at || nowIso,
      updated_at: nowIso
    };

    await ref.set(record, { merge: true });
    return record;
  }

  if (method === 'GET' && pathname === '/api/clients/me') {
    const user = await verifyBearerUser(req);
    if (!user) return sendJson(res, 401, { error: 'Entre com sua conta Google.' });

    const ref = db.collection('clients').doc(user.uid);
    const snap = await ref.get();
    let client = snap.exists ? snap.data() : null;
    let isNewRegistration = false;

    // Auto-register the person in /clients/{uid} as soon as they sign in with Google
    if (!client) {
      client = await upsertClientProfile(user, { name: user.name });
      isNewRegistration = true;
    } else if ((!client.photo_url && user.picture) || (!client.name && user.name)) {
      client = await upsertClientProfile(user, {});
    }

    const needsProfile =
      !client ||
      !client.phone_digits ||
      client.phone_digits.length < 10 ||
      !client.birth_date;

    return sendJson(res, 200, {
      client,
      is_new_registration: isNewRegistration,
      needs_profile: needsProfile,
      user: { uid: user.uid, email: user.email, name: user.name, picture: user.picture }
    });
  }

  if (method === 'PUT' && pathname === '/api/clients/me') {
    const user = await verifyBearerUser(req);
    if (!user) return sendJson(res, 401, { error: 'Faça login com o Google para salvar seu cadastro.' });

    const body = await readJsonBody(req);
    const name = String(body.name || user.name || '').trim();
    const phone = String(body.phone || '').trim();
    const digits = phone.replace(/\D/g, '');
    const parsedBirth = parseBirthDate(body.birth_date);

    if (name.length < 2) return sendJson(res, 400, { error: 'Informe seu nome completo.' });
    if (digits.length < 10) {
      return sendJson(res, 400, { error: 'Informe um WhatsApp/telefone válido com DDD.' });
    }
    if (!parsedBirth) {
      return sendJson(res, 400, { error: 'Informe uma data de nascimento válida.' });
    }

    const client = await upsertClientProfile(user, {
      name,
      phone,
      birth_date: parsedBirth.birth_date
    });
    return sendJson(res, 200, { client });
  }

  if (method === 'POST' && pathname === '/api/appointments') {
    const user = await verifyBearerUser(req);
    if (!user) {
      return sendJson(res, 401, { error: 'Faça login com o Google para confirmar seu agendamento.' });
    }

    const body = await readJsonBody(req);
    const clientName = String(body.client_name || user.name || '').trim();
    const clientPhone = String(body.client_phone || '').trim();
    const clientPhoneDigits = clientPhone.replace(/\D/g, '');
    const clientEmail = String(body.client_email || user.email || '').trim();
    const clientBirthDate = String(body.client_birth_date || '').trim();
    const clientNotes = String(body.client_notes || '').trim();
    const date = String(body.date || '').trim();
    const startTime = String(body.start_time || '').trim();
    const serviceIds = Array.isArray(body.service_ids)
      ? body.service_ids.map((s) => String(s).trim()).filter(Boolean)
      : [];

    if (clientName.length < 2) return sendJson(res, 400, { error: 'Informe seu nome completo.' });
    if (clientPhoneDigits.length < 10) {
      return sendJson(res, 400, { error: 'Informe um número de WhatsApp/telefone válido com DDD.' });
    }
    if (clientBirthDate && !parseBirthDate(clientBirthDate)) {
      return sendJson(res, 400, { error: 'Informe uma data de nascimento válida.' });
    }
    if (!serviceIds.length) return sendJson(res, 400, { error: 'Selecione pelo menos um serviço.' });
    if (!isValidDateStr(date) || timeToMinutes(startTime) === null) {
      return sendJson(res, 400, { error: 'Escolha uma data e um horário válidos.' });
    }

    const svcSnaps = await Promise.all(
      serviceIds.map((id) => db.collection('services').doc(id).get())
    );
    const services = svcSnaps
      .filter((s) => s.exists && s.data().active)
      .map((s) => ({ id: s.id, ...s.data() }));

    if (services.length !== serviceIds.length) {
      return sendJson(res, 400, { error: 'Um ou mais serviços selecionados não estão disponíveis.' });
    }

    const totalDuration = services.reduce((acc, s) => acc + s.duration_minutes, 0);
    const totalPrice = services.reduce((acc, s) => acc + s.price_cents, 0);
    const endTime = minutesToTime(timeToMinutes(startTime) + totalDuration);

    const availability = await getAvailableSlots(date, totalDuration);
    const isSlotFree = availability.open && availability.slots.some((s) => s.start_time === startTime);
    if (!isSlotFree) {
      return sendJson(res, 409, {
        error: 'Este horário acabou de ser reservado ou não comporta a duração total escolhida. Selecione outro horário.'
      });
    }

    const settings = await getSettings();
    const initialStatus = settings.require_approval === false ? 'confirmed' : 'pending';
    const code = await generateBookingCode();
    const nowIso = new Date().toISOString();

    const docRef = db.collection('appointments').doc();
    const apptData = {
      code,
      ownerId: user.uid,
      ownerEmail: user.email,
      client_name: clientName,
      client_phone: clientPhone,
      client_phone_digits: clientPhoneDigits,
      client_email: clientEmail,
      date,
      start_time: startTime,
      end_time: endTime,
      total_duration_minutes: totalDuration,
      total_price_cents: totalPrice,
      status: initialStatus,
      client_notes: clientNotes,
      admin_notes: '',
      source: 'online',
      services: services.map((s) => ({
        service_id: s.id,
        service_name: s.name,
        duration_minutes: s.duration_minutes,
        price_cents: s.price_cents
      })),
      created_at: nowIso,
      updated_at: nowIso
    };

    await docRef.set(apptData);
    await syncTvEntry(docRef.id, apptData);

    // Keep client profile registry up to date automatically
    const client = await upsertClientProfile(user, {
      name: clientName,
      phone: clientPhone,
      birth_date: clientBirthDate || undefined,
      appointmentDate: date
    });

    return sendJson(res, 201, { appointment: { id: docRef.id, ...apptData }, client });
  }

  if (method === 'GET' && pathname === '/api/appointments/mine') {
    const user = await verifyBearerUser(req);
    if (!user) return sendJson(res, 401, { error: 'Entre com sua conta Google para ver seus agendamentos.' });

    const snap = await db.collection('appointments').where('ownerId', '==', user.uid).get();
    const appointments = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.date + b.start_time).localeCompare(a.date + a.start_time));

    return sendJson(res, 200, { appointments });
  }

  const clientCancelMatch = pathname.match(/^\/api\/appointments\/([^/]+)\/cancel$/);
  if (method === 'POST' && clientCancelMatch) {
    const user = await verifyBearerUser(req);
    if (!user) return sendJson(res, 401, { error: 'Faça login com o Google para cancelar seu agendamento.' });

    const apptId = decodeURIComponent(clientCancelMatch[1]);
    const ref = db.collection('appointments').doc(apptId);
    const snap = await ref.get();
    if (!snap.exists) return sendJson(res, 404, { error: 'Agendamento não encontrado.' });

    const appt = snap.data();
    if (appt.ownerId !== user.uid) {
      return sendJson(res, 403, { error: 'Você só pode cancelar agendamentos criados pela sua conta.' });
    }
    if (!['pending', 'confirmed'].includes(appt.status)) {
      return sendJson(res, 400, { error: 'Este agendamento não pode mais ser cancelado.' });
    }

    const body = await readJsonBody(req);
    const reason = String(body.reason || '').trim();
    const nextNotes = reason
      ? [appt.client_notes, `Cancelado pela cliente: ${reason}`].filter(Boolean).join(' | ')
      : appt.client_notes;

    const updated = {
      ...appt,
      status: 'cancelled',
      client_notes: nextNotes,
      updated_at: new Date().toISOString()
    };
    await ref.set(updated);
    await syncTvEntry(apptId, updated);

    return sendJson(res, 200, { appointment: { id: apptId, ...updated } });
  }

  // --- ADMIN AUTH CHECK ---

  if (method === 'GET' && pathname === '/api/admin/me') {
    const { user, isAdmin } = await verifyAdminUser(req);
    if (!user) return sendJson(res, 200, { authenticated: false, isAdmin: false });
    return sendJson(res, 200, { authenticated: true, isAdmin, admin: user });
  }

  // --- ADMIN PROTECTED ROUTES ---

  if (pathname.startsWith('/api/admin/')) {
    const { user, isAdmin } = await verifyAdminUser(req);
    if (!user) return sendJson(res, 401, { error: 'Faça login com o Google para acessar o painel.' });
    if (!isAdmin) {
      return sendJson(res, 403, {
        error: `A conta ${user.email} não tem permissão de administradora. Entre com a conta autorizada da Josy.`
      });
    }

    if (method === 'GET' && pathname === '/api/admin/overview') {
      const { todayStr } = getBrazilNowInfo();
      const monthPrefix = todayStr.slice(0, 7);
      const [snap, clientsSnap] = await Promise.all([
        db.collection('appointments').get(),
        db.collection('clients').get()
      ]);
      const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const allClients = clientsSnap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
        ...computeBirthdayMeta(d.data().birth_date, todayStr)
      }));

      const pending = all
        .filter((a) => a.status === 'pending')
        .sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
      const activeConfirmed = all
        .filter((a) => ['in_progress', 'confirmed'].includes(a.status) && a.date >= todayStr)
        .sort(
          (a, b) =>
            (a.status === 'in_progress' ? 0 : 1) - (b.status === 'in_progress' ? 0 : 1) ||
            (a.date + a.start_time).localeCompare(b.date + b.start_time)
        );
      const confirmedToday = all.filter(
        (a) => a.date === todayStr && ['in_progress', 'confirmed'].includes(a.status)
      ).length;
      const completedMonth = all.filter(
        (a) => a.date.startsWith(monthPrefix) && a.status === 'completed'
      ).length;
      const revenueMonth = all
        .filter(
          (a) =>
            a.date.startsWith(monthPrefix) &&
            ['confirmed', 'in_progress', 'completed'].includes(a.status)
        )
        .reduce((acc, a) => acc + (a.total_price_cents || 0), 0);

      const birthdaysToday = allClients.filter((c) => c.is_birthday_today);
      const birthdaysMonth = allClients
        .filter((c) => c.is_birthday_month)
        .sort((a, b) => (a.birth_day || 99) - (b.birth_day || 99));
      const recentClients = [...allClients]
        .sort((a, b) => {
          if (a.is_birthday_today !== b.is_birthday_today) {
            return a.is_birthday_today ? -1 : 1;
          }
          return String(b.updated_at || b.created_at || '').localeCompare(
            String(a.updated_at || a.created_at || '')
          );
        })
        .slice(0, 6);

      return sendJson(res, 200, {
        today: todayStr,
        stats: {
          pending_count: pending.length,
          confirmed_today_count: confirmedToday,
          upcoming_confirmed_count: activeConfirmed.length,
          completed_month_count: completedMonth,
          revenue_month_cents: revenueMonth,
          total_clients_count: allClients.length,
          birthdays_today_count: birthdaysToday.length,
          birthdays_month_count: birthdaysMonth.length
        },
        next_pending: pending.slice(0, 5),
        next_confirmed: activeConfirmed.slice(0, 6),
        birthdays_month: birthdaysMonth.slice(0, 6),
        recent_clients: recentClients
      });
    }

    if (method === 'GET' && pathname === '/api/admin/clients') {
      const { todayStr } = getBrazilNowInfo();
      const filter = searchParams.get('filter') || 'all';
      const search = (searchParams.get('search') || '').trim().toLowerCase();
      const digits = search.replace(/\D/g, '');

      const snap = await db.collection('clients').get();
      const all = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ...data,
          ...computeBirthdayMeta(data.birth_date, todayStr)
        };
      });

      const filtered = all
        .filter((c) => {
          if (filter === 'month' && !c.is_birthday_month) return false;
          if (filter === 'upcoming' && c.days_until_birthday > 30) return false;
          if (search) {
            const hit =
              String(c.name || '').toLowerCase().includes(search) ||
              String(c.email || '').toLowerCase().includes(search) ||
              (digits && String(c.phone_digits || '').includes(digits));
            if (!hit) return false;
          }
          return true;
        })
        .sort((a, b) => {
          if (filter === 'month' || filter === 'upcoming') {
            return a.days_until_birthday - b.days_until_birthday;
          }
          return String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR');
        });

      const nextBirthday = [...all]
        .filter((c) => c.days_until_birthday < 999)
        .sort((a, b) => a.days_until_birthday - b.days_until_birthday)[0] || null;

      return sendJson(res, 200, {
        today: todayStr,
        stats: {
          total_clients: all.length,
          birthdays_today: all.filter((c) => c.is_birthday_today).length,
          birthdays_month: all.filter((c) => c.is_birthday_month).length,
          next_birthday: nextBirthday
        },
        clients: filtered
      });
    }

    if (method === 'POST' && pathname === '/api/admin/clients') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const phone = String(body.phone || '').trim();
      const digits = phone.replace(/\D/g, '');
      const email = String(body.email || '').trim().toLowerCase();
      const rawBirth = String(body.birth_date || '').trim();
      const parsedBirth = rawBirth ? parseBirthDate(rawBirth) : null;

      if (name.length < 2) return sendJson(res, 400, { error: 'Informe o nome completo da cliente.' });
      if (digits.length < 10) {
        return sendJson(res, 400, { error: 'Informe um WhatsApp/telefone válido com DDD.' });
      }
      if (rawBirth && !parsedBirth) {
        return sendJson(res, 400, { error: 'Informe uma data de nascimento válida.' });
      }

      const nowIso = new Date().toISOString();
      const ref = db.collection('clients').doc();
      const record = {
        uid: ref.id,
        name,
        email,
        photo_url: '',
        phone,
        phone_digits: digits,
        birth_date: parsedBirth ? parsedBirth.birth_date : '',
        birth_month: parsedBirth ? parsedBirth.birth_month : 0,
        birth_day: parsedBirth ? parsedBirth.birth_day : 0,
        appointments_count: 0,
        last_appointment_date: '',
        source: 'manual',
        created_at: nowIso,
        updated_at: nowIso
      };
      await ref.set(record);
      return sendJson(res, 201, { client: { id: ref.id, ...record } });
    }

    const adminClientMatch = pathname.match(/^\/api\/admin\/clients\/([^/]+)$/);
    if (method === 'PUT' && adminClientMatch) {
      const clientId = decodeURIComponent(adminClientMatch[1]);
      const ref = db.collection('clients').doc(clientId);
      const snap = await ref.get();
      if (!snap.exists) return sendJson(res, 404, { error: 'Cliente não encontrada.' });

      const existing = snap.data();
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const phone = String(body.phone || '').trim();
      const digits = phone.replace(/\D/g, '');
      const email = String(body.email !== undefined ? body.email : existing.email || '')
        .trim()
        .toLowerCase();
      const rawBirth = String(body.birth_date !== undefined ? body.birth_date : existing.birth_date || '').trim();
      const parsedBirth = rawBirth ? parseBirthDate(rawBirth) : null;

      if (name.length < 2) return sendJson(res, 400, { error: 'Informe o nome completo da cliente.' });
      if (digits.length < 10) {
        return sendJson(res, 400, { error: 'Informe um WhatsApp/telefone válido com DDD.' });
      }
      if (rawBirth && !parsedBirth) {
        return sendJson(res, 400, { error: 'Informe uma data de nascimento válida.' });
      }

      const updated = {
        ...existing,
        name,
        email,
        phone,
        phone_digits: digits,
        birth_date: parsedBirth ? parsedBirth.birth_date : '',
        birth_month: parsedBirth ? parsedBirth.birth_month : 0,
        birth_day: parsedBirth ? parsedBirth.birth_day : 0,
        updated_at: new Date().toISOString()
      };
      await ref.set(updated, { merge: true });
      return sendJson(res, 200, { client: { id: clientId, ...updated } });
    }

    if (method === 'DELETE' && adminClientMatch) {
      const clientId = decodeURIComponent(adminClientMatch[1]);
      await db.collection('clients').doc(clientId).delete();
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/admin/appointments') {
      const status = searchParams.get('status') || 'all';
      const date = searchParams.get('date') || '';
      const search = (searchParams.get('search') || '').trim().toLowerCase();
      const digits = search.replace(/\D/g, '');
      const order = { pending: 0, in_progress: 1, confirmed: 2, completed: 3, rejected: 4, cancelled: 4 };

      const snap = await db.collection('appointments').get();
      const appointments = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((a) => {
          if (status === 'closed' && !['rejected', 'cancelled'].includes(a.status)) return false;
          if (status !== 'all' && status !== 'closed' && a.status !== status) return false;
          if (date && isValidDateStr(date) && a.date !== date) return false;
          if (search) {
            const hit =
              String(a.client_name || '').toLowerCase().includes(search) ||
              String(a.code || '').toLowerCase().includes(search) ||
              (digits && String(a.client_phone_digits || '').includes(digits));
            if (!hit) return false;
          }
          return true;
        })
        .sort(
          (a, b) =>
            (order[a.status] ?? 9) - (order[b.status] ?? 9) ||
            (a.date + a.start_time).localeCompare(b.date + b.start_time)
        );

      return sendJson(res, 200, { appointments });
    }

    if (method === 'POST' && pathname === '/api/admin/appointments') {
      const body = await readJsonBody(req);
      const clientName = String(body.client_name || '').trim();
      const clientPhone = String(body.client_phone || '').trim();
      const clientPhoneDigits = clientPhone.replace(/\D/g, '');
      const date = String(body.date || '').trim();
      const startTime = String(body.start_time || '').trim();
      const status = ['confirmed', 'pending', 'in_progress'].includes(body.status)
        ? body.status
        : 'confirmed';
      const serviceIds = Array.isArray(body.service_ids)
        ? body.service_ids.map((s) => String(s).trim()).filter(Boolean)
        : [];

      if (clientName.length < 2) return sendJson(res, 400, { error: 'Informe o nome da cliente.' });
      if (clientPhoneDigits.length < 8) return sendJson(res, 400, { error: 'Informe um telefone válido.' });
      if (!serviceIds.length) return sendJson(res, 400, { error: 'Selecione pelo menos um serviço.' });
      if (!isValidDateStr(date) || timeToMinutes(startTime) === null) {
        return sendJson(res, 400, { error: 'Data ou horário inválido.' });
      }

      const svcSnaps = await Promise.all(
        serviceIds.map((id) => db.collection('services').doc(id).get())
      );
      const services = svcSnaps.filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() }));
      if (!services.length) return sendJson(res, 400, { error: 'Serviços inválidos.' });

      const totalDuration = services.reduce((acc, s) => acc + s.duration_minutes, 0);
      const totalPrice = services.reduce((acc, s) => acc + s.price_cents, 0);
      const endTime = minutesToTime(timeToMinutes(startTime) + totalDuration);

      if (!body.force) {
        const avail = await getAvailableSlots(date, totalDuration, { allowPast: true });
        const fits = avail.open && avail.slots.some((s) => s.start_time === startTime);
        if (!fits) {
          return sendJson(res, 409, {
            error: 'Há conflito de horário ou expediente fechado. Marque "Encaixe manual" se desejar confirmar mesmo assim.'
          });
        }
      }

      const code = await generateBookingCode();
      const nowIso = new Date().toISOString();
      const docRef = db.collection('appointments').doc();
      const apptData = {
        code,
        ownerId: user.uid,
        ownerEmail: user.email,
        client_name: clientName,
        client_phone: clientPhone,
        client_phone_digits: clientPhoneDigits,
        client_email: String(body.client_email || '').trim(),
        date,
        start_time: startTime,
        end_time: endTime,
        total_duration_minutes: totalDuration,
        total_price_cents: totalPrice,
        status,
        client_notes: String(body.client_notes || '').trim(),
        admin_notes: String(body.admin_notes || '').trim(),
        source: 'manual',
        services: services.map((s) => ({
          service_id: s.id,
          service_name: s.name,
          duration_minutes: s.duration_minutes,
          price_cents: s.price_cents
        })),
        created_at: nowIso,
        updated_at: nowIso
      };

      await docRef.set(apptData);
      await syncTvEntry(docRef.id, apptData);

      return sendJson(res, 201, { appointment: { id: docRef.id, ...apptData } });
    }

    const apptIdMatch = pathname.match(/^\/api\/admin\/appointments\/([^/]+)$/);
    if (apptIdMatch) {
      const id = decodeURIComponent(apptIdMatch[1]);
      const ref = db.collection('appointments').doc(id);
      const snap = await ref.get();
      if (!snap.exists) return sendJson(res, 404, { error: 'Agendamento não encontrado.' });

      if (method === 'PATCH') {
        const existing = snap.data();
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
          timeToMinutes(nextStart) + (existing.total_duration_minutes || 30)
        );
        const nextAdminNotes =
          body.admin_notes !== undefined ? String(body.admin_notes).trim() : existing.admin_notes;

        const scheduleChanged = nextDate !== existing.date || nextStart !== existing.start_time;
        const reactivating =
          !['pending', 'confirmed', 'in_progress'].includes(existing.status) &&
          ['pending', 'confirmed', 'in_progress'].includes(nextStatus);

        if ((scheduleChanged || reactivating) && !body.force) {
          const avail = await getAvailableSlots(nextDate, existing.total_duration_minutes, {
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

        const updated = {
          ...existing,
          status: nextStatus,
          date: nextDate,
          start_time: nextStart,
          end_time: nextEnd,
          admin_notes: nextAdminNotes,
          updated_at: new Date().toISOString()
        };

        await ref.set(updated);
        await syncTvEntry(id, updated);
        return sendJson(res, 200, { appointment: { id, ...updated } });
      }

      if (method === 'DELETE') {
        await ref.delete();
        await syncTvEntry(id, null);
        return sendJson(res, 200, { ok: true });
      }
    }

    // --- SERVICES CRUD ---

    if (method === 'GET' && pathname === '/api/admin/services') {
      const snap = await db.collection('services').get();
      const services = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
      return sendJson(res, 200, { services });
    }

    if (method === 'POST' && pathname === '/api/admin/services') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      if (name.length < 2) return sendJson(res, 400, { error: 'Informe o nome do serviço.' });

      const existingSnap = await db.collection('services').get();
      const maxOrder = existingSnap.docs.reduce(
        (m, d) => Math.max(m, Number(d.data().sort_order) || 0),
        0
      );

      const ref = db.collection('services').doc();
      const svc = {
        name,
        category: String(body.category || 'Cabelos').trim(),
        description: String(body.description || '').trim(),
        duration_minutes: Math.max(15, Number(body.duration_minutes) || 30),
        price_cents: Math.max(0, Math.round(Number(body.price_cents) || 0)),
        active: body.active !== false,
        sort_order: maxOrder + 1
      };
      await ref.set(svc);
      return sendJson(res, 201, { service: { id: ref.id, ...svc } });
    }

    const svcMatch = pathname.match(/^\/api\/admin\/services\/([^/]+)$/);
    if (svcMatch) {
      const id = decodeURIComponent(svcMatch[1]);
      const ref = db.collection('services').doc(id);
      const snap = await ref.get();
      if (!snap.exists) return sendJson(res, 404, { error: 'Serviço não encontrado.' });

      if (method === 'PUT') {
        const existing = snap.data();
        const body = await readJsonBody(req);
        const name = body.name !== undefined ? String(body.name).trim() : existing.name;
        if (name.length < 2) return sendJson(res, 400, { error: 'Informe o nome do serviço.' });

        const updated = {
          ...existing,
          name,
          category: body.category !== undefined ? String(body.category).trim() : existing.category,
          description: body.description !== undefined ? String(body.description).trim() : existing.description,
          duration_minutes:
            body.duration_minutes !== undefined
              ? Math.max(15, Number(body.duration_minutes) || existing.duration_minutes)
              : existing.duration_minutes,
          price_cents:
            body.price_cents !== undefined
              ? Math.max(0, Math.round(Number(body.price_cents)))
              : existing.price_cents,
          active: body.active !== undefined ? Boolean(body.active) : existing.active
        };
        await ref.set(updated);
        return sendJson(res, 200, { service: { id, ...updated } });
      }

      if (method === 'DELETE') {
        await ref.delete();
        return sendJson(res, 200, { ok: true });
      }
    }

    // --- SCHEDULE & BLOCKS ---

    if (method === 'GET' && pathname === '/api/admin/schedule') {
      const [settings, hoursSnap, blocksSnap] = await Promise.all([
        getSettings(),
        db.collection('business_hours').get(),
        db.collection('blocked_slots').get()
      ]);
      const hours = hoursSnap.docs
        .map((d) => d.data())
        .sort((a, b) => a.day_of_week - b.day_of_week);
      const blocks = blocksSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.date + (a.start_time || '')).localeCompare(b.date + (b.start_time || '')));

      return sendJson(res, 200, {
        hours,
        blocks,
        slot_interval_minutes: Number(settings.slot_interval_minutes) || 30
      });
    }

    if (method === 'PUT' && pathname === '/api/admin/schedule/hours') {
      const body = await readJsonBody(req);
      const batch = db.batch();
      if (Array.isArray(body.hours)) {
        for (const h of body.hours) {
          const dow = Number(h.day_of_week);
          if (dow < 0 || dow > 6) continue;
          batch.set(db.collection('business_hours').doc(String(dow)), {
            day_of_week: dow,
            is_open: Boolean(h.is_open),
            open_time: h.open_time || '09:00',
            close_time: h.close_time || '19:00',
            break_start: h.break_start || '',
            break_end: h.break_end || ''
          });
        }
      }
      if (body.slot_interval_minutes) {
        const val = Math.max(15, Math.min(60, Number(body.slot_interval_minutes) || 30));
        batch.set(db.collection('settings').doc('public'), { slot_interval_minutes: val }, { merge: true });
      }
      await batch.commit();
      const snap = await db.collection('business_hours').get();
      const hours = snap.docs.map((d) => d.data()).sort((a, b) => a.day_of_week - b.day_of_week);
      return sendJson(res, 200, { hours });
    }

    if (method === 'POST' && pathname === '/api/admin/schedule/blocks') {
      const body = await readJsonBody(req);
      const date = String(body.date || '').trim();
      const allDay = body.all_day !== false;
      const startTime = allDay ? '' : String(body.start_time || '').trim();
      const endTime = allDay ? '' : String(body.end_time || '').trim();
      const reason = String(body.reason || '').trim();

      if (!isValidDateStr(date)) return sendJson(res, 400, { error: 'Data inválida.' });
      if (!allDay) {
        const s = timeToMinutes(startTime);
        const e = timeToMinutes(endTime);
        if (s === null || e === null || s >= e) {
          return sendJson(res, 400, { error: 'Informe horário inicial e final válidos.' });
        }
      }

      const ref = db.collection('blocked_slots').doc();
      const block = { date, all_day: allDay, start_time: startTime, end_time: endTime, reason };
      await ref.set(block);
      return sendJson(res, 201, { block: { id: ref.id, ...block } });
    }

    const blockMatch = pathname.match(/^\/api\/admin\/schedule\/blocks\/([^/]+)$/);
    if (method === 'DELETE' && blockMatch) {
      await db.collection('blocked_slots').doc(decodeURIComponent(blockMatch[1])).delete();
      return sendJson(res, 200, { ok: true });
    }

    // --- SETTINGS & AUTHORIZED ADMIN EMAILS ---

    if (method === 'GET' && pathname === '/api/admin/settings') {
      const [settings, adminEmails] = await Promise.all([getSettings(), getAdminEmails()]);
      return sendJson(res, 200, { settings, admin_emails: adminEmails });
    }

    if (method === 'PUT' && pathname === '/api/admin/settings') {
      const body = await readJsonBody(req);
      const patch = {};
      const stringKeys = [
        'salon_name',
        'salon_tagline',
        'salon_phone',
        'salon_whatsapp',
        'salon_instagram',
        'salon_address',
        'salon_bio',
        'cancellation_policy',
        'tv_theme',
        'tv_density',
        'tv_scope',
        'tv_message'
      ];
      for (const k of stringKeys) {
        if (body[k] !== undefined) patch[k] = String(body[k]).trim();
      }
      if (body.require_approval !== undefined) {
        patch.require_approval = body.require_approval === true || body.require_approval === 'true';
      }
      if (body.tv_show_pending !== undefined) {
        patch.tv_show_pending = body.tv_show_pending === true || body.tv_show_pending === 'true';
      }
      if (body.tv_rotate_seconds !== undefined) {
        patch.tv_rotate_seconds = Math.max(5, Math.min(60, Number(body.tv_rotate_seconds) || 12));
      }

      if (Object.keys(patch).length > 0) {
        await db.collection('settings').doc('public').set(patch, { merge: true });
      }

      if (Array.isArray(body.admin_emails)) {
        const cleaned = [
          ...new Set([
            DEFAULT_ADMIN_EMAIL,
            user.email,
            ...body.admin_emails.map((e) => String(e || '').trim().toLowerCase()).filter((e) => e.includes('@'))
          ])
        ];
        await db.collection('private_config').doc('admins').set({ admin_emails: cleaned });
      }

      const [settings, adminEmails] = await Promise.all([getSettings(), getAdminEmails()]);
      return sendJson(res, 200, { settings, admin_emails: adminEmails });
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
      const corsHeaders = getCorsHeaders(req);
      for (const [k, v] of Object.entries(corsHeaders)) {
        res.setHeader(k, v);
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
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

server.listen(PORT, HOST, () => {
  console.log(`Salão da Josy rodando em http://localhost:${PORT}`);
});
