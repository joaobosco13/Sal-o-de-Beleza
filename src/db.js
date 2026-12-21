const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'salao.db');
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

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
    if (weekday !== 0) return dateStr; // Skip Sunday
  }
  return getBrazilTodayOffset(daysOffsetStart);
}

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      admin_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (admin_id) REFERENCES admin_users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      duration_minutes INTEGER NOT NULL,
      price_cents INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS business_hours (
      day_of_week INTEGER PRIMARY KEY,
      is_open INTEGER NOT NULL DEFAULT 1,
      open_time TEXT NOT NULL DEFAULT '09:00',
      close_time TEXT NOT NULL DEFAULT '19:00',
      break_start TEXT DEFAULT '12:00',
      break_end TEXT DEFAULT '13:00'
    );

    CREATE TABLE IF NOT EXISTS blocked_slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      all_day INTEGER NOT NULL DEFAULT 1,
      start_time TEXT,
      end_time TEXT,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      client_name TEXT NOT NULL,
      client_phone TEXT NOT NULL,
      client_phone_digits TEXT NOT NULL,
      client_email TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      total_duration_minutes INTEGER NOT NULL,
      total_price_cents INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      client_notes TEXT NOT NULL DEFAULT '',
      admin_notes TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'online',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS appointment_services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id INTEGER NOT NULL,
      service_id INTEGER,
      service_name TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      price_cents INTEGER NOT NULL,
      FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(date);
    CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);
    CREATE INDEX IF NOT EXISTS idx_appointments_phone ON appointments(client_phone_digits);
    CREATE INDEX IF NOT EXISTS idx_blocked_date ON blocked_slots(date);
  `);

  seedDefaults();
}

function seedDefaults() {
  const defaultSettings = {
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
  };

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }

  const adminCount = db.prepare('SELECT COUNT(*) AS count FROM admin_users').get().count;
  if (adminCount === 0) {
    db.prepare(
      'INSERT INTO admin_users (email, name, password_hash) VALUES (?, ?, ?)'
    ).run('josy@salaodajosy.com', 'Josy Oliveira', hashPassword('josy2026'));
  }

  const hoursCount = db.prepare('SELECT COUNT(*) AS count FROM business_hours').get().count;
  if (hoursCount === 0) {
    const insertHour = db.prepare(
      'INSERT INTO business_hours (day_of_week, is_open, open_time, close_time, break_start, break_end) VALUES (?, ?, ?, ?, ?, ?)'
    );
    // 0 = Domingo, 1 = Segunda ... 6 = Sábado
    const defaults = [
      [0, 0, '09:00', '17:00', null, null],
      [1, 0, '09:00', '18:00', '12:00', '13:00'], // Segunda fechado (tradicional de salão no BR)
      [2, 1, '09:00', '19:00', '12:00', '13:00'],
      [3, 1, '09:00', '19:00', '12:00', '13:00'],
      [4, 1, '09:00', '19:00', '12:00', '13:00'],
      [5, 1, '09:00', '19:30', '12:00', '13:00'],
      [6, 1, '08:30', '17:30', '12:30', '13:00']
    ];
    for (const row of defaults) {
      insertHour.run(...row);
    }
  }

  const servicesCount = db.prepare('SELECT COUNT(*) AS count FROM services').get().count;
  if (servicesCount === 0) {
    const insertService = db.prepare(
      'INSERT INTO services (name, category, description, duration_minutes, price_cents, active, sort_order) VALUES (?, ?, ?, ?, ?, 1, ?)'
    );
    const seedServices = [
      ['Corte Feminino + Finalização', 'Cabelos', 'Consultoria de visagismo, higienização, corte personalizado e escova modelada.', 60, 9500, 1],
      ['Escova Modelada', 'Cabelos', 'Lavagem revitalizante e escova com movimento natural e brilho duradouro.', 45, 6500, 2],
      ['Corte + Hidratação + Escova', 'Cabelos', 'Combo completo de renovação com máscara nutritiva e finalização.', 90, 15500, 3],
      ['Hidratação & Nutrição Profunda', 'Tratamentos & Cor', 'Reposição hídrica e lipídica para fios macios, alinhados e luminosos.', 60, 11000, 4],
      ['Reconstrução Capilar', 'Tratamentos & Cor', 'Tratamento intensivo com queratina e aminoácidos para fios sensibilizados.', 75, 14500, 5],
      ['Retoque de Raiz + Escova', 'Tratamentos & Cor', 'Coloração precisa com proteção da fibra capilar e finalização.', 120, 19500, 6],
      ['Morena Iluminada / Mechas', 'Tratamentos & Cor', 'Iluminação sob medida com tonalização e tratamento pós-química.', 180, 38000, 7],
      ['Manicure Clássica', 'Mãos & Pés', 'Cutilagem delicada, hidratação e esmaltação com acabamento impecável.', 45, 4200, 8],
      ['Pedicure & Spa dos Pés', 'Mãos & Pés', 'Esfoliação suave, cutilagem, hidratação profunda e esmaltação.', 50, 5200, 9],
      ['Combo Mão + Pé', 'Mãos & Pés', 'Cuidado completo de manicure e pedicure em um único atendimento.', 90, 8500, 10],
      ['Design de Sobrancelhas', 'Sobrancelhas & Make', 'Mapeamento facial para realçar o olhar com naturalidade.', 30, 4500, 11],
      ['Design com Henna', 'Sobrancelhas & Make', 'Modelagem personalizada com preenchimento suave e efeito natural.', 45, 6200, 12],
      ['Maquiagem Social', 'Sobrancelhas & Make', 'Preparação de pele luminosa e maquiagem de longa duração para eventos.', 60, 16500, 13]
    ];
    for (const s of seedServices) {
      insertService.run(...s);
    }
  }

  const apptCount = db.prepare('SELECT COUNT(*) AS count FROM appointments').get().count;
  if (apptCount === 0) {
    const allServices = db.prepare('SELECT * FROM services ORDER BY sort_order ASC').all();
    const byName = (part) => allServices.find((s) => s.name.includes(part)) || allServices[0];

    const day1 = getNextOpenDate(1);
    const day2 = getNextOpenDate(2);
    const day3 = getNextOpenDate(3);
    const pastDay = getBrazilTodayOffset(-1);

    const insertAppt = db.prepare(`
      INSERT INTO appointments (
        code, client_name, client_phone, client_phone_digits, client_email,
        date, start_time, end_time, total_duration_minutes, total_price_cents,
        status, client_notes, admin_notes, source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertApptService = db.prepare(`
      INSERT INTO appointment_services (appointment_id, service_id, service_name, duration_minutes, price_cents)
      VALUES (?, ?, ?, ?, ?)
    `);

    const seedAppts = [
      {
        code: 'JOSY-4102',
        client_name: 'Renata Oliveira',
        client_phone: '(11) 98421-9011',
        client_email: '',
        date: day1,
        start_time: '09:00',
        end_time: '10:00',
        status: 'in_progress',
        client_notes: 'Corte repicado leve.',
        admin_notes: 'Na cadeira agora.',
        source: 'online',
        services: [byName('Corte Feminino')]
      },
      {
        code: 'JOSY-4821',
        client_name: 'Camila Ferreira',
        client_phone: '(11) 98765-4321',
        client_email: 'camila.f@email.com',
        date: day1,
        start_time: '10:00',
        end_time: '11:30',
        status: 'pending',
        client_notes: 'Quero manter o comprimento e dar mais leveza nas pontas.',
        admin_notes: '',
        source: 'online',
        services: [byName('Corte + Hidratação')]
      },
      {
        code: 'JOSY-4915',
        client_name: 'Aline Costa',
        client_phone: '(11) 98332-4410',
        client_email: '',
        date: day1,
        start_time: '17:30',
        end_time: '18:30',
        status: 'confirmed',
        client_notes: '',
        admin_notes: '',
        source: 'online',
        services: [byName('Hidratação')]
      },
      {
        code: 'JOSY-5194',
        client_name: 'Mariana Souza',
        client_phone: '(11) 99123-8840',
        client_email: '',
        date: day1,
        start_time: '14:00',
        end_time: '15:30',
        status: 'pending',
        client_notes: 'Primeira vez no salão! Preferência por esmalte nude.',
        admin_notes: '',
        source: 'online',
        services: [byName('Combo Mão + Pé')]
      },
      {
        code: 'JOSY-3740',
        client_name: 'Fernanda Lima',
        client_phone: '(11) 97412-5509',
        client_email: 'fernanda.lima@email.com',
        date: day1,
        start_time: '16:00',
        end_time: '17:00',
        status: 'confirmed',
        client_notes: 'Evento à noite, escova com ondas leves.',
        admin_notes: 'Confirmado! Separar protetor térmico de brilho.',
        source: 'online',
        services: [byName('Escova Modelada'), byName('Design de Sobrancelhas')]
      },
      {
        code: 'JOSY-6023',
        client_name: 'Juliana Rocha',
        client_phone: '(11) 98204-1190',
        client_email: '',
        date: day2,
        start_time: '09:30',
        end_time: '11:30',
        status: 'confirmed',
        client_notes: '',
        admin_notes: 'Tonalizante 7.1 reservado.',
        source: 'manual',
        services: [byName('Retoque de Raiz')]
      },
      {
        code: 'JOSY-2910',
        client_name: 'Patrícia Mendes',
        client_phone: '(11) 99540-7721',
        client_email: '',
        date: pastDay,
        start_time: '15:00',
        end_time: '16:00',
        status: 'completed',
        client_notes: '',
        admin_notes: 'Adorou o resultado da nutrição.',
        source: 'online',
        services: [byName('Hidratação')]
      },
      {
        code: 'JOSY-6408',
        client_name: 'Beatriz Alves',
        client_phone: '(11) 99610-3328',
        client_email: '',
        date: day3,
        start_time: '13:30',
        end_time: '14:30',
        status: 'pending',
        client_notes: 'Maquiagem leve para formatura.',
        admin_notes: '',
        source: 'online',
        services: [byName('Maquiagem Social')]
      }
    ];

    for (const a of seedAppts) {
      const totalDur = a.services.reduce((acc, s) => acc + s.duration_minutes, 0);
      const totalPrice = a.services.reduce((acc, s) => acc + s.price_cents, 0);
      const digits = a.client_phone.replace(/\D/g, '');
      const res = insertAppt.run(
        a.code,
        a.client_name,
        a.client_phone,
        digits,
        a.client_email,
        a.date,
        a.start_time,
        a.end_time,
        totalDur,
        totalPrice,
        a.status,
        a.client_notes,
        a.admin_notes,
        a.source
      );
      const apptId = Number(res.lastInsertRowid);
      for (const s of a.services) {
        insertApptService.run(apptId, s.id, s.name, s.duration_minutes, s.price_cents);
      }
    }
  }
}

function getSettingsMap() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const row of rows) map[row.key] = row.value;
  return map;
}

function hydrateAppointments(rows) {
  if (!rows.length) return [];
  const stmt = db.prepare(
    'SELECT service_id, service_name, duration_minutes, price_cents FROM appointment_services WHERE appointment_id = ? ORDER BY id ASC'
  );
  return rows.map((row) => ({
    ...row,
    services: stmt.all(row.id)
  }));
}

module.exports = {
  db,
  initDatabase,
  hashPassword,
  verifyPassword,
  getSettingsMap,
  hydrateAppointments,
  getBrazilTodayOffset
};
