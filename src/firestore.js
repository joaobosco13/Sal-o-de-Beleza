const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

const configPath = path.join(__dirname, '..', 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const adminApp =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(adminApp);
const db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);

const DEFAULT_ADMIN_EMAIL = 'joaobosco1349@gmail.com';

function getBrazilTodayOffset(daysOffset = 0) {
  const now = new Date();
  const brNow = new Date(now.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  brNow.setDate(brNow.getDate() + daysOffset);
  const y = brNow.getFullYear();
  const m = String(brNow.getMonth() + 1).padStart(2, '0');
  const d = String(brNow.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getNextOpenDate(daysOffsetStart = 0) {
  for (let i = daysOffsetStart; i < daysOffsetStart + 10; i++) {
    const dateStr = getBrazilTodayOffset(i);
    const weekday = new Date(`${dateStr}T12:00:00`).getDay();
    if (weekday !== 0 && weekday !== 1) return dateStr;
  }
  return getBrazilTodayOffset(daysOffsetStart);
}

const DEFAULT_SETTINGS = {
  salon_name: 'Salão da Josy',
  salon_tagline:
    'Escolha seus serviços, selecione o melhor horário na agenda da Josy e acompanhe a liberação do seu atendimento de forma simples e transparente.',
  salon_phone: '(11) 99842-3150',
  salon_whatsapp: '5511998423150',
  salon_instagram: '@salaodajosy',
  salon_address: 'Rua das Magnólias, 248 — Jardim Primavera',
  salon_bio:
    'Um ateliê acolhedor dedicado ao cuidado individual. Cada atendimento acontece com hora marcada e atenção exclusiva da Josy, unindo técnica autoral, produtos selecionados e um momento de pausa só seu.',
  require_approval: true,
  slot_interval_minutes: 30,
  cancellation_policy:
    'Caso precise reagendar ou cancelar, avise com pelo menos 4 horas de antecedência para liberarmos o horário.',
  tv_theme: 'light',
  tv_density: 'compact',
  tv_scope: 'upcoming',
  tv_show_pending: true,
  tv_rotate_seconds: 12,
  tv_message:
    'Bem-vinda ao Salão da Josy · Fique à vontade para tomar um café enquanto aguarda · Wi-Fi: SalaoDaJosy · Instagram: @salaodajosy'
};

let seedPromise = null;

async function ensureSeeded() {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const settingsRef = db.collection('settings').doc('public');
    const snap = await settingsRef.get();
    if (snap.exists) return;

    const batch = db.batch();
    batch.set(settingsRef, DEFAULT_SETTINGS);
    batch.set(db.collection('private_config').doc('admins'), {
      admin_emails: [DEFAULT_ADMIN_EMAIL]
    });

    const defaultHours = [
      { day_of_week: 0, is_open: false, open_time: '09:00', close_time: '17:00', break_start: '', break_end: '' },
      { day_of_week: 1, is_open: false, open_time: '09:00', close_time: '18:00', break_start: '12:00', break_end: '13:00' },
      { day_of_week: 2, is_open: true, open_time: '09:00', close_time: '19:00', break_start: '12:00', break_end: '13:00' },
      { day_of_week: 3, is_open: true, open_time: '09:00', close_time: '19:00', break_start: '12:00', break_end: '13:00' },
      { day_of_week: 4, is_open: true, open_time: '09:00', close_time: '19:00', break_start: '12:00', break_end: '13:00' },
      { day_of_week: 5, is_open: true, open_time: '09:00', close_time: '19:30', break_start: '12:00', break_end: '13:00' },
      { day_of_week: 6, is_open: true, open_time: '08:30', close_time: '17:30', break_start: '12:30', break_end: '13:00' }
    ];
    for (const h of defaultHours) {
      batch.set(db.collection('business_hours').doc(String(h.day_of_week)), h);
    }

    const seedServices = [
      { id: 'svc_corte', name: 'Corte Feminino + Finalização', category: 'Cabelos', description: 'Consultoria de visagismo, higienização, corte personalizado e escova modelada.', duration_minutes: 60, price_cents: 9500, active: true, sort_order: 1 },
      { id: 'svc_escova', name: 'Escova Modelada', category: 'Cabelos', description: 'Lavagem revitalizante e escova com movimento natural e brilho duradouro.', duration_minutes: 45, price_cents: 6500, active: true, sort_order: 2 },
      { id: 'svc_combo_cabelo', name: 'Corte + Hidratação + Escova', category: 'Cabelos', description: 'Combo completo de renovação com máscara nutritiva e finalização.', duration_minutes: 90, price_cents: 15500, active: true, sort_order: 3 },
      { id: 'svc_hidratacao', name: 'Hidratação & Nutrição Profunda', category: 'Tratamentos & Cor', description: 'Reposição hídrica e lipídica para fios macios, alinhados e luminosos.', duration_minutes: 60, price_cents: 11000, active: true, sort_order: 4 },
      { id: 'svc_reconstrucao', name: 'Reconstrução Capilar', category: 'Tratamentos & Cor', description: 'Tratamento intensivo com queratina e aminoácidos para fios sensibilizados.', duration_minutes: 75, price_cents: 14500, active: true, sort_order: 5 },
      { id: 'svc_raiz', name: 'Retoque de Raiz + Escova', category: 'Tratamentos & Cor', description: 'Coloração precisa com proteção da fibra capilar e finalização.', duration_minutes: 120, price_cents: 19500, active: true, sort_order: 6 },
      { id: 'svc_mechas', name: 'Morena Iluminada / Mechas', category: 'Tratamentos & Cor', description: 'Iluminação sob medida com tonalização e tratamento pós-química.', duration_minutes: 180, price_cents: 38000, active: true, sort_order: 7 },
      { id: 'svc_manicure', name: 'Manicure Clássica', category: 'Mãos & Pés', description: 'Cutilagem delicada, hidratação e esmaltação com acabamento impecável.', duration_minutes: 45, price_cents: 4200, active: true, sort_order: 8 },
      { id: 'svc_pedicure', name: 'Pedicure & Spa dos Pés', category: 'Mãos & Pés', description: 'Esfoliação suave, cutilagem, hidratação profunda e esmaltação.', duration_minutes: 50, price_cents: 5200, active: true, sort_order: 9 },
      { id: 'svc_mao_pe', name: 'Combo Mão + Pé', category: 'Mãos & Pés', description: 'Cuidado completo de manicure e pedicure em um único atendimento.', duration_minutes: 90, price_cents: 8500, active: true, sort_order: 10 },
      { id: 'svc_sobrancelha', name: 'Design de Sobrancelhas', category: 'Sobrancelhas & Make', description: 'Mapeamento facial para realçar o olhar com naturalidade.', duration_minutes: 30, price_cents: 4500, active: true, sort_order: 11 },
      { id: 'svc_henna', name: 'Design com Henna', category: 'Sobrancelhas & Make', description: 'Modelagem personalizada com preenchimento suave e efeito natural.', duration_minutes: 45, price_cents: 6200, active: true, sort_order: 12 },
      { id: 'svc_make', name: 'Maquiagem Social', category: 'Sobrancelhas & Make', description: 'Preparação de pele luminosa e maquiagem de longa duração para eventos.', duration_minutes: 60, price_cents: 16500, active: true, sort_order: 13 }
    ];

    for (const s of seedServices) {
      const { id, ...data } = s;
      batch.set(db.collection('services').doc(id), data);
    }

    const day1 = getNextOpenDate(1);
    const day2 = getNextOpenDate(2);
    const nowIso = new Date().toISOString();

    const seedAppts = [
      {
        id: 'appt_seed_1',
        code: 'JOSY-4102',
        ownerId: 'salon_seed',
        ownerEmail: '',
        client_name: 'Renata Oliveira',
        client_phone: '(11) 98421-9011',
        client_phone_digits: '11984219011',
        client_email: '',
        date: day1,
        start_time: '09:00',
        end_time: '10:00',
        total_duration_minutes: 60,
        total_price_cents: 9500,
        status: 'in_progress',
        client_notes: 'Corte repicado leve.',
        admin_notes: 'Em atendimento agora.',
        source: 'manual',
        services: [{ service_id: 'svc_corte', service_name: 'Corte Feminino + Finalização', duration_minutes: 60, price_cents: 9500 }],
        created_at: nowIso,
        updated_at: nowIso
      },
      {
        id: 'appt_seed_2',
        code: 'JOSY-4821',
        ownerId: 'salon_seed',
        ownerEmail: '',
        client_name: 'Camila Ferreira',
        client_phone: '(11) 98765-4321',
        client_phone_digits: '11987654321',
        client_email: '',
        date: day1,
        start_time: '10:00',
        end_time: '11:30',
        total_duration_minutes: 90,
        total_price_cents: 15500,
        status: 'pending',
        client_notes: 'Quero manter o comprimento e dar mais leveza nas pontas.',
        admin_notes: '',
        source: 'online',
        services: [{ service_id: 'svc_combo_cabelo', service_name: 'Corte + Hidratação + Escova', duration_minutes: 90, price_cents: 15500 }],
        created_at: nowIso,
        updated_at: nowIso
      },
      {
        id: 'appt_seed_3',
        code: 'JOSY-3740',
        ownerId: 'salon_seed',
        ownerEmail: '',
        client_name: 'Fernanda Lima',
        client_phone: '(11) 97412-5509',
        client_phone_digits: '11974125509',
        client_email: '',
        date: day1,
        start_time: '16:00',
        end_time: '17:15',
        total_duration_minutes: 75,
        total_price_cents: 11000,
        status: 'confirmed',
        client_notes: 'Evento à noite, escova com ondas leves.',
        admin_notes: 'Horário liberado! Te espero no salão.',
        source: 'online',
        services: [
          { service_id: 'svc_escova', service_name: 'Escova Modelada', duration_minutes: 45, price_cents: 6500 },
          { service_id: 'svc_sobrancelha', service_name: 'Design de Sobrancelhas', duration_minutes: 30, price_cents: 4500 }
        ],
        created_at: nowIso,
        updated_at: nowIso
      },
      {
        id: 'appt_seed_4',
        code: 'JOSY-6023',
        ownerId: 'salon_seed',
        ownerEmail: '',
        client_name: 'Juliana Rocha',
        client_phone: '(11) 98204-1190',
        client_phone_digits: '11982041190',
        client_email: '',
        date: day2,
        start_time: '09:30',
        end_time: '11:30',
        total_duration_minutes: 120,
        total_price_cents: 19500,
        status: 'confirmed',
        client_notes: '',
        admin_notes: 'Tonalizante 7.1 reservado.',
        source: 'manual',
        services: [{ service_id: 'svc_raiz', service_name: 'Retoque de Raiz + Escova', duration_minutes: 120, price_cents: 19500 }],
        created_at: nowIso,
        updated_at: nowIso
      }
    ];

    for (const a of seedAppts) {
      const { id, ...data } = a;
      batch.set(db.collection('appointments').doc(id), data);
      batch.set(db.collection('tv_entries').doc(id), toTvEntry(data));
    }

    await batch.commit();
  })().catch((err) => {
    seedPromise = null;
    throw err;
  });

  return seedPromise;
}

function toTvEntry(appt) {
  return {
    code: appt.code,
    client_name: appt.client_name,
    date: appt.date,
    start_time: appt.start_time,
    end_time: appt.end_time,
    total_duration_minutes: appt.total_duration_minutes,
    status: appt.status,
    services: (appt.services || []).map((s) => s.service_name || String(s))
  };
}

async function syncTvEntry(id, appt) {
  const ref = db.collection('tv_entries').doc(String(id));
  if (!appt || !['pending', 'confirmed', 'in_progress', 'completed'].includes(appt.status)) {
    await ref.delete().catch(() => {});
    return;
  }
  await ref.set(toTvEntry(appt));
}

async function getSettings() {
  await ensureSeeded();
  const snap = await db.collection('settings').doc('public').get();
  return { ...DEFAULT_SETTINGS, ...(snap.exists ? snap.data() : {}) };
}

async function getAdminEmails() {
  await ensureSeeded();
  const snap = await db.collection('private_config').doc('admins').get();
  const list = snap.exists && Array.isArray(snap.data().admin_emails)
    ? snap.data().admin_emails
    : [DEFAULT_ADMIN_EMAIL];
  const normalized = [...new Set([DEFAULT_ADMIN_EMAIL, ...list.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean)])];
  return normalized;
}

async function verifyBearerUser(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: String(decoded.email || '').toLowerCase(),
      name: decoded.name || decoded.email || 'Usuária',
      picture: decoded.picture || ''
    };
  } catch {
    return null;
  }
}

async function verifyAdminUser(req) {
  const user = await verifyBearerUser(req);
  if (!user || !user.email) return { user, isAdmin: false };
  const allowed = await getAdminEmails();
  const isAdmin = allowed.includes(user.email);
  if (isAdmin) {
    // Sync /admins/{uid} so Firestore Security Rules isAdmin() stays authoritative
    await db
      .collection('admins')
      .doc(user.uid)
      .set({ email: user.email, name: user.name, role: 'admin' }, { merge: true });
  }
  return { user, isAdmin };
}

module.exports = {
  db,
  adminAuth,
  firebaseConfig,
  DEFAULT_SETTINGS,
  DEFAULT_ADMIN_EMAIL,
  ensureSeeded,
  getSettings,
  getAdminEmails,
  syncTvEntry,
  toTvEntry,
  verifyBearerUser,
  verifyAdminUser,
  getBrazilTodayOffset
};
