window.JosyStaticApi = (() => {
  const STORE_KEY = 'salao_da_josy_static_db_v1';
  const SESSION_KEY = 'salao_da_josy_static_session';

  function getBrazilTodayOffset(daysOffset = 0) {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysOffset);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getNextOpenDate(startOffset = 1) {
    for (let i = startOffset; i < startOffset + 10; i++) {
      const ds = getBrazilTodayOffset(i);
      const dow = new Date(`${ds}T12:00:00`).getDay();
      if (dow !== 0 && dow !== 1) return ds;
    }
    return getBrazilTodayOffset(startOffset);
  }

  function timeToMinutes(hhmm) {
    if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  function minutesToTime(total) {
    const h = Math.floor(total / 60);
    const m = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function intervalsOverlap(a1, a2, b1, b2) {
    return a1 < b2 && b1 < a2;
  }

  function createSeedData() {
    const services = [
      { id: 1, name: 'Corte Feminino + Finalização', category: 'Cabelos', description: 'Consultoria de visagismo, higienização, corte personalizado e escova modelada.', duration_minutes: 60, price_cents: 9500, active: 1, sort_order: 1 },
      { id: 2, name: 'Escova Modelada', category: 'Cabelos', description: 'Lavagem revitalizante e escova com movimento natural e brilho duradouro.', duration_minutes: 45, price_cents: 6500, active: 1, sort_order: 2 },
      { id: 3, name: 'Corte + Hidratação + Escova', category: 'Cabelos', description: 'Combo completo de renovação com máscara nutritiva e finalização.', duration_minutes: 90, price_cents: 15500, active: 1, sort_order: 3 },
      { id: 4, name: 'Hidratação & Nutrição Profunda', category: 'Tratamentos & Cor', description: 'Reposição hídrica e lipídica para fios macios, alinhados e luminosos.', duration_minutes: 60, price_cents: 11000, active: 1, sort_order: 4 },
      { id: 5, name: 'Reconstrução Capilar', category: 'Tratamentos & Cor', description: 'Tratamento intensivo com queratina e aminoácidos para fios sensibilizados.', duration_minutes: 75, price_cents: 14500, active: 1, sort_order: 5 },
      { id: 6, name: 'Retoque de Raiz + Escova', category: 'Tratamentos & Cor', description: 'Coloração precisa com proteção da fibra capilar e finalização.', duration_minutes: 120, price_cents: 19500, active: 1, sort_order: 6 },
      { id: 7, name: 'Morena Iluminada / Mechas', category: 'Tratamentos & Cor', description: 'Iluminação sob medida com tonalização e tratamento pós-química.', duration_minutes: 180, price_cents: 38000, active: 1, sort_order: 7 },
      { id: 8, name: 'Manicure Clássica', category: 'Mãos & Pés', description: 'Cutilagem delicada, hidratação e esmaltação com acabamento impecável.', duration_minutes: 45, price_cents: 4200, active: 1, sort_order: 8 },
      { id: 9, name: 'Pedicure & Spa dos Pés', category: 'Mãos & Pés', description: 'Esfoliação suave, cutilagem, hidratação profunda e esmaltação.', duration_minutes: 50, price_cents: 5200, active: 1, sort_order: 9 },
      { id: 10, name: 'Combo Mão + Pé', category: 'Mãos & Pés', description: 'Cuidado completo de manicure e pedicure em um único atendimento.', duration_minutes: 90, price_cents: 8500, active: 1, sort_order: 10 },
      { id: 11, name: 'Design de Sobrancelhas', category: 'Sobrancelhas & Make', description: 'Mapeamento facial para realçar o olhar com naturalidade.', duration_minutes: 30, price_cents: 4500, active: 1, sort_order: 11 },
      { id: 12, name: 'Design com Henna', category: 'Sobrancelhas & Make', description: 'Modelagem personalizada com preenchimento suave e efeito natural.', duration_minutes: 45, price_cents: 6200, active: 1, sort_order: 12 },
      { id: 13, name: 'Maquiagem Social', category: 'Sobrancelhas & Make', description: 'Preparação de pele luminosa e maquiagem de longa duração para eventos.', duration_minutes: 60, price_cents: 16500, active: 1, sort_order: 13 }
    ];

    const d1 = getNextOpenDate(1);
    const d2 = getNextOpenDate(2);
    const d3 = getNextOpenDate(3);
    const pastDay = getBrazilTodayOffset(-1);

    return {
      admin: {
        id: 1,
        email: 'josy@salaodajosy.com',
        name: 'Josy Oliveira',
        password: 'josy2026'
      },
      settings: {
        salon_name: 'Salão da Josy',
        salon_tagline:
          'Escolha seus serviços, selecione o melhor horário na agenda da Josy e acompanhe a liberação do seu atendimento de forma simples e transparente.',
        salon_phone: '(11) 99842-3150',
        salon_whatsapp: '5511998423150',
        salon_instagram: '@salaodajosy',
        salon_address: 'Rua das Magnólias, 248 — Jardim Primavera',
        salon_bio:
          'Um ateliê acolhedor dedicado ao cuidado individual. Cada atendimento acontece com hora marcada e atenção exclusiva da Josy, unindo técnica autoral, produtos selecionados e um momento de pausa só seu.',
        require_approval: 'true',
        slot_interval_minutes: '30',
        cancellation_policy:
          'Caso precise reagendar ou cancelar, avise com pelo menos 4 horas de antecedência para liberarmos o horário.',
        tv_theme: 'light',
        tv_density: 'compact',
        tv_scope: 'upcoming',
        tv_show_pending: 'true',
        tv_rotate_seconds: '12',
        tv_message:
          'Bem-vinda ao Salão da Josy · Fique à vontade para tomar um café enquanto aguarda · Wi-Fi: SalaoDaJosy · Instagram: @salaodajosy'
      },
      businessHours: [
        { day_of_week: 0, is_open: 0, open_time: '09:00', close_time: '17:00', break_start: null, break_end: null },
        { day_of_week: 1, is_open: 0, open_time: '09:00', close_time: '18:00', break_start: '12:00', break_end: '13:00' },
        { day_of_week: 2, is_open: 1, open_time: '09:00', close_time: '19:00', break_start: '12:00', break_end: '13:00' },
        { day_of_week: 3, is_open: 1, open_time: '09:00', close_time: '19:00', break_start: '12:00', break_end: '13:00' },
        { day_of_week: 4, is_open: 1, open_time: '09:00', close_time: '19:00', break_start: '12:00', break_end: '13:00' },
        { day_of_week: 5, is_open: 1, open_time: '09:00', close_time: '19:30', break_start: '12:00', break_end: '13:00' },
        { day_of_week: 6, is_open: 1, open_time: '08:30', close_time: '17:30', break_start: '12:30', break_end: '13:00' }
      ],
      services,
      blocks: [],
      nextId: 220,
      appointments: [
        {
          id: 100, code: 'JOSY-4102', client_name: 'Renata Oliveira', client_phone: '(11) 98421-9011', client_phone_digits: '11984219011', client_email: '',
          date: d1, start_time: '09:00', end_time: '10:00', total_duration_minutes: 60, total_price_cents: 9500,
          status: 'in_progress', client_notes: 'Corte repicado leve.', admin_notes: 'Na cadeira agora.', source: 'online',
          services: [{ service_id: 1, service_name: 'Corte Feminino + Finalização', duration_minutes: 60, price_cents: 9500 }]
        },
        {
          id: 101, code: 'JOSY-4821', client_name: 'Camila Ferreira', client_phone: '(11) 98765-4321', client_phone_digits: '11987654321', client_email: 'camila.f@email.com',
          date: d1, start_time: '10:00', end_time: '11:30', total_duration_minutes: 90, total_price_cents: 15500,
          status: 'pending', client_notes: 'Quero manter o comprimento e dar mais leveza nas pontas.', admin_notes: '', source: 'online',
          services: [{ service_id: 3, service_name: 'Corte + Hidratação + Escova', duration_minutes: 90, price_cents: 15500 }]
        },
        {
          id: 102, code: 'JOSY-5194', client_name: 'Mariana Souza', client_phone: '(11) 99123-8840', client_phone_digits: '11991238840', client_email: '',
          date: d1, start_time: '14:00', end_time: '15:30', total_duration_minutes: 90, total_price_cents: 8500,
          status: 'pending', client_notes: 'Primeira vez no salão! Preferência por esmalte nude.', admin_notes: '', source: 'online',
          services: [{ service_id: 10, service_name: 'Combo Mão + Pé', duration_minutes: 90, price_cents: 8500 }]
        },
        {
          id: 103, code: 'JOSY-3740', client_name: 'Fernanda Lima', client_phone: '(11) 97412-5509', client_phone_digits: '11974125509', client_email: 'fernanda.lima@email.com',
          date: d1, start_time: '16:00', end_time: '17:15', total_duration_minutes: 75, total_price_cents: 11000,
          status: 'confirmed', client_notes: 'Evento à noite, escova com ondas leves.', admin_notes: 'Confirmado! Separar protetor térmico de brilho.', source: 'online',
          services: [
            { service_id: 2, service_name: 'Escova Modelada', duration_minutes: 45, price_cents: 6500 },
            { service_id: 11, service_name: 'Design de Sobrancelhas', duration_minutes: 30, price_cents: 4500 }
          ]
        },
        {
          id: 107, code: 'JOSY-4915', client_name: 'Aline Costa', client_phone: '(11) 98332-4410', client_phone_digits: '11983324410', client_email: '',
          date: d1, start_time: '17:30', end_time: '18:30', total_duration_minutes: 60, total_price_cents: 11000,
          status: 'confirmed', client_notes: '', admin_notes: '', source: 'online',
          services: [{ service_id: 4, service_name: 'Hidratação & Nutrição Profunda', duration_minutes: 60, price_cents: 11000 }]
        },
        {
          id: 104, code: 'JOSY-6023', client_name: 'Juliana Rocha', client_phone: '(11) 98204-1190', client_phone_digits: '11982041190', client_email: '',
          date: d2, start_time: '09:30', end_time: '11:30', total_duration_minutes: 120, total_price_cents: 19500,
          status: 'confirmed', client_notes: '', admin_notes: 'Tonalizante 7.1 reservado.', source: 'manual',
          services: [{ service_id: 6, service_name: 'Retoque de Raiz + Escova', duration_minutes: 120, price_cents: 19500 }]
        },
        {
          id: 108, code: 'JOSY-6118', client_name: 'Larissa Gomes', client_phone: '(11) 99714-2289', client_phone_digits: '11997142289', client_email: '',
          date: d2, start_time: '13:30', end_time: '14:15', total_duration_minutes: 45, total_price_cents: 6200,
          status: 'confirmed', client_notes: '', admin_notes: '', source: 'online',
          services: [{ service_id: 12, service_name: 'Design com Henna', duration_minutes: 45, price_cents: 6200 }]
        },
        {
          id: 109, code: 'JOSY-6204', client_name: 'Vanessa Ribeiro', client_phone: '(11) 99201-6640', client_phone_digits: '11992016640', client_email: '',
          date: d2, start_time: '15:00', end_time: '16:15', total_duration_minutes: 75, total_price_cents: 14500,
          status: 'confirmed', client_notes: '', admin_notes: '', source: 'online',
          services: [{ service_id: 5, service_name: 'Reconstrução Capilar', duration_minutes: 75, price_cents: 14500 }]
        },
        {
          id: 105, code: 'JOSY-2910', client_name: 'Patrícia Mendes', client_phone: '(11) 99540-7721', client_phone_digits: '11995407721', client_email: '',
          date: pastDay, start_time: '15:00', end_time: '16:00', total_duration_minutes: 60, total_price_cents: 11000,
          status: 'completed', client_notes: '', admin_notes: 'Adorou o resultado da nutrição.', source: 'online',
          services: [{ service_id: 4, service_name: 'Hidratação & Nutrição Profunda', duration_minutes: 60, price_cents: 11000 }]
        },
        {
          id: 106, code: 'JOSY-6408', client_name: 'Beatriz Alves', client_phone: '(11) 99610-3328', client_phone_digits: '11996103328', client_email: '',
          date: d3, start_time: '13:30', end_time: '14:30', total_duration_minutes: 60, total_price_cents: 16500,
          status: 'pending', client_notes: 'Maquiagem leve para formatura.', admin_notes: '', source: 'online',
          services: [{ service_id: 13, service_name: 'Maquiagem Social', duration_minutes: 60, price_cents: 16500 }]
        }
      ]
    };
  }

  let memDb = null;
  function loadDb() {
    if (memDb) return memDb;
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        memDb = JSON.parse(raw);
        return memDb;
      }
    } catch {}
    memDb = createSeedData();
    saveDb(memDb);
    return memDb;
  }

  function saveDb(data) {
    memDb = data;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch {}
  }

  function isLoggedIn() {
    try {
      return Boolean(sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY));
    } catch {
      return false;
    }
  }

  function setLoggedIn(flag) {
    try {
      if (flag) {
        sessionStorage.setItem(SESSION_KEY, 'static-josy-token');
        localStorage.setItem(SESSION_KEY, 'static-josy-token');
      } else {
        sessionStorage.removeItem(SESSION_KEY);
        localStorage.removeItem(SESSION_KEY);
      }
    } catch {}
  }

  function makeError(message, status = 400) {
    const err = new Error(message);
    err.status = status;
    return err;
  }

  function calcSlots(db, dateStr, durationMinutes = 30, opts = {}) {
    const { excludeId = null, allowPast = false } = opts;
    const todayStr = getBrazilTodayOffset(0);
    if (!allowPast && dateStr < todayStr) return { open: false, reason: 'Data anterior a hoje', slots: [] };

    const dow = new Date(`${dateStr}T12:00:00`).getDay();
    const h = db.businessHours.find((x) => x.day_of_week === dow);
    if (!h || !h.is_open) return { open: false, reason: 'Salão fechado neste dia da semana', slots: [] };

    const blocks = db.blocks.filter((b) => b.date === dateStr);
    const full = blocks.find((b) => b.all_day === 1);
    if (full) return { open: false, reason: full.reason || 'Agenda fechada nesta data', slots: [] };

    const step = Math.max(15, Number(db.settings.slot_interval_minutes) || 30);
    const dur = Math.max(15, Number(durationMinutes) || 30);
    const openM = timeToMinutes(h.open_time);
    const closeM = timeToMinutes(h.close_time);
    const bStart = timeToMinutes(h.break_start);
    const bEnd = timeToMinutes(h.break_end);

    const occupied = db.appointments
      .filter((a) => a.date === dateStr && (a.status === 'pending' || a.status === 'confirmed' || a.status === 'in_progress') && a.id !== excludeId)
      .map((a) => ({ s: timeToMinutes(a.start_time), e: timeToMinutes(a.end_time) }));

    const partials = blocks
      .filter((b) => b.all_day === 0 && b.start_time && b.end_time)
      .map((b) => ({ s: timeToMinutes(b.start_time), e: timeToMinutes(b.end_time) }));

    const now = new Date();
    const minutesNow = now.getHours() * 60 + now.getMinutes();

    const slots = [];
    for (let t = openM; t + dur <= closeM; t += step) {
      const end = t + dur;
      if (!allowPast && dateStr === todayStr && t < minutesNow + 15) continue;
      if (bStart !== null && bEnd !== null && bStart < bEnd && intervalsOverlap(t, end, bStart, bEnd)) continue;
      if (partials.some((p) => intervalsOverlap(t, end, p.s, p.e))) continue;
      if (occupied.some((o) => intervalsOverlap(t, end, o.s, o.e))) continue;
      slots.push({ start_time: minutesToTime(t), end_time: minutesToTime(end) });
    }

    return { open: true, slots };
  }

  async function request(rawUrl, options = {}) {
    const db = loadDb();
    const method = (options.method || 'GET').toUpperCase();
    const urlObj = new URL(rawUrl.replace(/^\.\//, '/'), 'https://static.local');
    const pathname = urlObj.pathname;
    const sp = urlObj.searchParams;
    const body = options.body ? JSON.parse(options.body) : {};

    // PUBLIC
    if (method === 'GET' && pathname === '/api/public/bootstrap') {
      return {
        settings: { ...db.settings },
        services: db.services.filter((s) => s.active).sort((a, b) => a.sort_order - b.sort_order),
        businessHours: [...db.businessHours]
      };
    }

    if (method === 'GET' && pathname === '/api/public/tv') {
      const today = getBrazilTodayOffset(0);
      const dateParam = sp.get('date') || '';
      const scope = sp.get('scope') || db.settings.tv_scope || 'upcoming';
      const showPending = (sp.get('show_pending') || db.settings.tv_show_pending) !== 'false';
      const allowed = showPending
        ? ['in_progress', 'confirmed', 'pending', 'completed']
        : ['in_progress', 'confirmed', 'completed'];
      const order = { in_progress: 0, confirmed: 1, pending: 2, completed: 3 };

      const list = db.appointments
        .filter((a) => {
          if (!allowed.includes(a.status)) return false;
          if (dateParam) return a.date === dateParam;
          if (scope === 'today') return a.date === today;
          return a.date >= today;
        })
        .sort((a, b) => (order[a.status] - order[b.status]) || (a.date + a.start_time).localeCompare(b.date + b.start_time))
        .slice(0, 80)
        .map((a) => ({
          id: a.id,
          code: a.code,
          client_name: a.client_name,
          date: a.date,
          start_time: a.start_time,
          end_time: a.end_time,
          total_duration_minutes: a.total_duration_minutes,
          status: a.status,
          services: (a.services || []).map((s) => s.service_name || s)
        }));

      return {
        today,
        salon: {
          name: db.settings.salon_name || 'Salão da Josy',
          instagram: db.settings.salon_instagram || '',
          phone: db.settings.salon_phone || ''
        },
        tv: {
          theme: db.settings.tv_theme || 'light',
          density: db.settings.tv_density || 'compact',
          scope,
          show_pending: showPending,
          rotate_seconds: Math.max(5, Number(db.settings.tv_rotate_seconds) || 12),
          message: db.settings.tv_message || ''
        },
        appointments: list
      };
    }

    if (method === 'GET' && pathname === '/api/public/calendar') {
      const days = Number(sp.get('days')) || 21;
      const dur = Number(sp.get('duration')) || 30;
      const calendar = [];
      for (let i = 0; i < days; i++) {
        const ds = getBrazilTodayOffset(i);
        const info = calcSlots(db, ds, dur);
        calendar.push({
          date: ds,
          weekday: new Date(`${ds}T12:00:00`).getDay(),
          open: info.open,
          available_count: info.slots.length,
          reason: info.open ? (info.slots.length === 0 ? 'Agenda lotada' : '') : info.reason
        });
      }
      return { calendar };
    }

    if (method === 'GET' && pathname === '/api/public/slots') {
      const date = sp.get('date') || '';
      const dur = Number(sp.get('duration')) || 30;
      return calcSlots(db, date, dur);
    }

    if (method === 'POST' && pathname === '/api/public/appointments') {
      const name = String(body.client_name || '').trim();
      const phone = String(body.client_phone || '').trim();
      const digits = phone.replace(/\D/g, '');
      const ids = Array.isArray(body.service_ids) ? body.service_ids.map(Number) : [];
      if (name.length < 2) throw makeError('Informe seu nome completo.');
      if (digits.length < 10) throw makeError('Informe um WhatsApp/telefone válido com DDD.');
      const svcs = db.services.filter((s) => s.active && ids.includes(s.id));
      if (!svcs.length) throw makeError('Selecione pelo menos um serviço.');
      const totalDur = svcs.reduce((acc, s) => acc + s.duration_minutes, 0);
      const totalPrice = svcs.reduce((acc, s) => acc + s.price_cents, 0);
      const avail = calcSlots(db, body.date, totalDur);
      if (!avail.open || !avail.slots.some((s) => s.start_time === body.start_time)) {
        throw makeError('Este horário não está mais disponível. Escolha outro horário.', 409);
      }
      const code = `JOSY-${Math.floor(1000 + Math.random() * 9000)}`;
      const appt = {
        id: ++db.nextId,
        code,
        client_name: name,
        client_phone: phone,
        client_phone_digits: digits,
        client_email: String(body.client_email || '').trim(),
        date: body.date,
        start_time: body.start_time,
        end_time: minutesToTime(timeToMinutes(body.start_time) + totalDur),
        total_duration_minutes: totalDur,
        total_price_cents: totalPrice,
        status: db.settings.require_approval === 'false' ? 'confirmed' : 'pending',
        client_notes: String(body.client_notes || '').trim(),
        admin_notes: '',
        source: 'online',
        services: svcs.map((s) => ({
          service_id: s.id,
          service_name: s.name,
          duration_minutes: s.duration_minutes,
          price_cents: s.price_cents
        }))
      };
      db.appointments.unshift(appt);
      saveDb(db);
      return { appointment: appt };
    }

    if (method === 'GET' && pathname === '/api/public/appointments/lookup') {
      const q = String(sp.get('query') || '').trim();
      const upper = q.toUpperCase();
      const digits = q.replace(/\D/g, '');
      const list = db.appointments.filter((a) => {
        if (upper.startsWith('JOSY-')) return a.code.toUpperCase() === upper;
        if (digits.length === 4) return a.code.toUpperCase() === `JOSY-${digits}`;
        if (digits.length >= 8) return a.client_phone_digits.includes(digits.slice(-9));
        return false;
      });
      return { appointments: list };
    }

    const cancelMatch = pathname.match(/^\/api\/public\/appointments\/([A-Za-z0-9-]+)\/cancel$/);
    if (method === 'POST' && cancelMatch) {
      const code = cancelMatch[1].toUpperCase();
      const phoneDigits = String(body.phone || '').replace(/\D/g, '');
      const appt = db.appointments.find((a) => a.code.toUpperCase() === code);
      if (!appt) throw makeError('Agendamento não encontrado.', 404);
      if (phoneDigits.length < 4 || !appt.client_phone_digits.endsWith(phoneDigits.slice(-4))) {
        throw makeError('Confirme os 4 últimos dígitos do WhatsApp cadastrado.', 403);
      }
      appt.status = 'cancelled';
      if (body.reason) appt.client_notes = [appt.client_notes, `Cancelado pela cliente: ${body.reason}`].filter(Boolean).join(' | ');
      saveDb(db);
      return { appointment: appt };
    }

    // ADMIN AUTH
    if (method === 'POST' && pathname === '/api/admin/login') {
      const email = String(body.email || '').trim().toLowerCase();
      const pass = String(body.password || '');
      if (email !== db.admin.email.toLowerCase() || pass !== db.admin.password) {
        throw makeError('E-mail ou senha inválidos.', 401);
      }
      setLoggedIn(true);
      return {
        admin: { id: db.admin.id, email: db.admin.email, name: db.admin.name },
        token: 'static-josy-token'
      };
    }

    if (method === 'POST' && pathname === '/api/admin/logout') {
      setLoggedIn(false);
      return { ok: true };
    }

    if (method === 'GET' && pathname === '/api/admin/me') {
      if (!isLoggedIn()) return { authenticated: false };
      return {
        authenticated: true,
        admin: { id: db.admin.id, email: db.admin.email, name: db.admin.name }
      };
    }

    // ADMIN PROTECTED
    if (pathname.startsWith('/api/admin/')) {
      if (!isLoggedIn()) throw makeError('Sessão expirada. Faça login novamente.', 401);

      if (method === 'POST' && pathname === '/api/admin/password') {
        if (String(body.current_password || '') !== db.admin.password) {
          throw makeError('A senha atual informada está incorreta.');
        }
        if (!body.new_password || String(body.new_password).length < 6) {
          throw makeError('A nova senha deve ter pelo menos 6 caracteres.');
        }
        db.admin.password = String(body.new_password);
        saveDb(db);
        return { ok: true };
      }

      if (method === 'GET' && pathname === '/api/admin/overview') {
        const today = getBrazilTodayOffset(0);
        const monthPrefix = today.slice(0, 7);
        const pending = db.appointments.filter((a) => a.status === 'pending').sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
        const confirmed = db.appointments.filter((a) => a.status === 'confirmed' && a.date >= today).sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
        const confirmedToday = db.appointments.filter((a) => a.status === 'confirmed' && a.date === today).length;
        const completedMonth = db.appointments.filter((a) => a.status === 'completed' && a.date.startsWith(monthPrefix)).length;
        const rev = db.appointments
          .filter((a) => (a.status === 'confirmed' || a.status === 'completed') && a.date.startsWith(monthPrefix))
          .reduce((acc, a) => acc + a.total_price_cents, 0);

        return {
          today,
          stats: {
            pending_count: pending.length,
            confirmed_today_count: confirmedToday,
            upcoming_confirmed_count: confirmed.length,
            completed_month_count: completedMonth,
            revenue_month_cents: rev
          },
          next_pending: pending.slice(0, 5),
          next_confirmed: confirmed.slice(0, 5)
        };
      }

      if (method === 'GET' && pathname === '/api/admin/appointments') {
        const status = sp.get('status') || 'all';
        const date = sp.get('date') || '';
        const search = (sp.get('search') || '').trim().toLowerCase();
        const digits = search.replace(/\D/g, '');
        const order = { pending: 0, confirmed: 1, completed: 2, rejected: 3, cancelled: 3 };
        const list = db.appointments
          .filter((a) => {
            if (status === 'closed' && !['rejected', 'cancelled'].includes(a.status)) return false;
            if (status !== 'all' && status !== 'closed' && a.status !== status) return false;
            if (date && a.date !== date) return false;
            if (search) {
              const hit =
                a.client_name.toLowerCase().includes(search) ||
                a.code.toLowerCase().includes(search) ||
                (digits && a.client_phone_digits.includes(digits));
              if (!hit) return false;
            }
            return true;
          })
          .sort((a, b) => (order[a.status] - order[b.status]) || (a.date + a.start_time).localeCompare(b.date + b.start_time));
        return { appointments: list };
      }

      if (method === 'POST' && pathname === '/api/admin/appointments') {
        const ids = Array.isArray(body.service_ids) ? body.service_ids.map(Number) : [];
        const svcs = db.services.filter((s) => ids.includes(s.id));
        if (!svcs.length) throw makeError('Selecione pelo menos um serviço.');
        const totalDur = svcs.reduce((acc, s) => acc + s.duration_minutes, 0);
        const totalPrice = svcs.reduce((acc, s) => acc + s.price_cents, 0);
        const appt = {
          id: ++db.nextId,
          code: `JOSY-${Math.floor(1000 + Math.random() * 9000)}`,
          client_name: String(body.client_name || '').trim(),
          client_phone: String(body.client_phone || '').trim(),
          client_phone_digits: String(body.client_phone || '').replace(/\D/g, ''),
          client_email: '',
          date: body.date,
          start_time: body.start_time,
          end_time: minutesToTime(timeToMinutes(body.start_time) + totalDur),
          total_duration_minutes: totalDur,
          total_price_cents: totalPrice,
          status: body.status || 'confirmed',
          client_notes: '',
          admin_notes: String(body.admin_notes || '').trim(),
          source: 'manual',
          services: svcs.map((s) => ({
            service_id: s.id,
            service_name: s.name,
            duration_minutes: s.duration_minutes,
            price_cents: s.price_cents
          }))
        };
        db.appointments.unshift(appt);
        saveDb(db);
        return { appointment: appt };
      }

      const apptMatch = pathname.match(/^\/api\/admin\/appointments\/(\d+)$/);
      if (apptMatch) {
        const id = Number(apptMatch[1]);
        const idx = db.appointments.findIndex((a) => a.id === id);
        if (idx === -1) throw makeError('Agendamento não encontrado.', 404);
        if (method === 'PATCH') {
          const a = db.appointments[idx];
          if (body.status) a.status = body.status;
          if (body.date) a.date = body.date;
          if (body.start_time) {
            a.start_time = body.start_time;
            a.end_time = minutesToTime(timeToMinutes(body.start_time) + a.total_duration_minutes);
          }
          if (body.admin_notes !== undefined) a.admin_notes = String(body.admin_notes).trim();
          saveDb(db);
          return { appointment: a };
        }
        if (method === 'DELETE') {
          db.appointments.splice(idx, 1);
          saveDb(db);
          return { ok: true };
        }
      }

      if (method === 'GET' && pathname === '/api/admin/services') {
        return { services: [...db.services].sort((a, b) => a.sort_order - b.sort_order) };
      }

      if (method === 'POST' && pathname === '/api/admin/services') {
        const svc = {
          id: ++db.nextId,
          name: String(body.name || '').trim(),
          category: String(body.category || 'Cabelos').trim(),
          description: String(body.description || '').trim(),
          duration_minutes: Math.max(15, Number(body.duration_minutes) || 30),
          price_cents: Math.max(0, Math.round(Number(body.price_cents) || 0)),
          active: body.active === false ? 0 : 1,
          sort_order: db.services.length + 1
        };
        db.services.push(svc);
        saveDb(db);
        return { service: svc };
      }

      const svcMatch = pathname.match(/^\/api\/admin\/services\/(\d+)$/);
      if (svcMatch) {
        const id = Number(svcMatch[1]);
        const idx = db.services.findIndex((s) => s.id === id);
        if (idx === -1) throw makeError('Serviço não encontrado.', 404);
        if (method === 'PUT') {
          const s = db.services[idx];
          s.name = body.name !== undefined ? String(body.name).trim() : s.name;
          s.category = body.category !== undefined ? String(body.category).trim() : s.category;
          s.description = body.description !== undefined ? String(body.description).trim() : s.description;
          s.duration_minutes = body.duration_minutes !== undefined ? Number(body.duration_minutes) : s.duration_minutes;
          s.price_cents = body.price_cents !== undefined ? Math.round(Number(body.price_cents)) : s.price_cents;
          s.active = body.active !== undefined ? (body.active ? 1 : 0) : s.active;
          saveDb(db);
          return { service: s };
        }
        if (method === 'DELETE') {
          db.services.splice(idx, 1);
          saveDb(db);
          return { ok: true };
        }
      }

      if (method === 'GET' && pathname === '/api/admin/schedule') {
        return {
          hours: [...db.businessHours],
          blocks: [...db.blocks],
          slot_interval_minutes: Number(db.settings.slot_interval_minutes) || 30
        };
      }

      if (method === 'PUT' && pathname === '/api/admin/schedule/hours') {
        if (Array.isArray(body.hours)) {
          db.businessHours = body.hours.map((h) => ({
            day_of_week: Number(h.day_of_week),
            is_open: h.is_open ? 1 : 0,
            open_time: h.open_time || '09:00',
            close_time: h.close_time || '19:00',
            break_start: h.break_start || null,
            break_end: h.break_end || null
          }));
        }
        if (body.slot_interval_minutes) {
          db.settings.slot_interval_minutes = String(body.slot_interval_minutes);
        }
        saveDb(db);
        return { hours: db.businessHours };
      }

      if (method === 'POST' && pathname === '/api/admin/schedule/blocks') {
        const block = {
          id: ++db.nextId,
          date: body.date,
          all_day: body.all_day !== false ? 1 : 0,
          start_time: body.all_day !== false ? null : body.start_time,
          end_time: body.all_day !== false ? null : body.end_time,
          reason: String(body.reason || '').trim()
        };
        db.blocks.push(block);
        saveDb(db);
        return { block };
      }

      const blkMatch = pathname.match(/^\/api\/admin\/schedule\/blocks\/(\d+)$/);
      if (method === 'DELETE' && blkMatch) {
        db.blocks = db.blocks.filter((b) => b.id !== Number(blkMatch[1]));
        saveDb(db);
        return { ok: true };
      }

      if (method === 'GET' && pathname === '/api/admin/settings') {
        return { settings: { ...db.settings } };
      }

      if (method === 'PUT' && pathname === '/api/admin/settings') {
        Object.assign(db.settings, body);
        saveDb(db);
        return { settings: { ...db.settings } };
      }
    }

    throw makeError('Rota não encontrada.', 404);
  }

  return { request };
})();
