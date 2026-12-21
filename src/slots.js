const { db, ensureSeeded, getSettings } = require('./firestore');

function timeToMinutes(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function intervalsOverlap(startA, endA, startB, endB) {
  return startA < endB && startB < endA;
}

function getBrazilNowInfo() {
  const now = new Date();
  const br = new Date(now.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const y = br.getFullYear();
  const m = String(br.getMonth() + 1).padStart(2, '0');
  const d = String(br.getDate()).padStart(2, '0');
  const todayStr = `${y}-${m}-${d}`;
  const minutesNow = br.getHours() * 60 + br.getMinutes();
  return { todayStr, minutesNow };
}

function isValidDateStr(dateStr) {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr) && !Number.isNaN(Date.parse(`${dateStr}T12:00:00`));
}

function computeSlotsForDate(dateStr, durationMinutes, ctx, options = {}) {
  const { excludeAppointmentId = null, allowPast = false } = options;
  const { todayStr, minutesNow, hoursMap, blocksByDate, apptsByDate, step } = ctx;

  if (!isValidDateStr(dateStr)) {
    return { open: false, reason: 'Data inválida', slots: [] };
  }
  if (!allowPast && dateStr < todayStr) {
    return { open: false, reason: 'Data anterior a hoje', slots: [] };
  }

  const weekday = new Date(`${dateStr}T12:00:00`).getDay();
  const hours = hoursMap.get(weekday);
  if (!hours || !hours.is_open) {
    return { open: false, reason: 'Salão fechado neste dia da semana', slots: [] };
  }

  const blocks = blocksByDate.get(dateStr) || [];
  const fullDayBlock = blocks.find((b) => b.all_day === true);
  if (fullDayBlock) {
    return {
      open: false,
      reason: fullDayBlock.reason || 'Agenda fechada nesta data',
      slots: []
    };
  }

  const duration = Math.max(15, Number(durationMinutes) || 30);
  const openMin = timeToMinutes(hours.open_time);
  const closeMin = timeToMinutes(hours.close_time);
  const breakStart = timeToMinutes(hours.break_start);
  const breakEnd = timeToMinutes(hours.break_end);

  if (openMin === null || closeMin === null || openMin >= closeMin) {
    return { open: false, reason: 'Expediente não configurado', slots: [] };
  }

  const occupied = (apptsByDate.get(dateStr) || [])
    .filter((a) => a.id !== excludeAppointmentId && ['pending', 'confirmed', 'in_progress'].includes(a.status))
    .map((a) => ({ start: timeToMinutes(a.start_time), end: timeToMinutes(a.end_time) }))
    .filter((r) => r.start !== null && r.end !== null);

  const partialBlocks = blocks
    .filter((b) => !b.all_day && b.start_time && b.end_time)
    .map((b) => ({ start: timeToMinutes(b.start_time), end: timeToMinutes(b.end_time) }))
    .filter((r) => r.start !== null && r.end !== null);

  const slots = [];
  for (let start = openMin; start + duration <= closeMin; start += step) {
    const end = start + duration;
    if (!allowPast && dateStr === todayStr && start < minutesNow + 15) continue;
    if (breakStart !== null && breakEnd !== null && breakStart < breakEnd) {
      if (intervalsOverlap(start, end, breakStart, breakEnd)) continue;
    }
    if (partialBlocks.some((b) => intervalsOverlap(start, end, b.start, b.end))) continue;
    if (occupied.some((o) => intervalsOverlap(start, end, o.start, o.end))) continue;
    slots.push({ start_time: minutesToTime(start), end_time: minutesToTime(end) });
  }

  return {
    open: true,
    hours: {
      open_time: hours.open_time,
      close_time: hours.close_time,
      break_start: hours.break_start || '',
      break_end: hours.break_end || ''
    },
    slots
  };
}

async function loadAvailabilityContext(startDate, endDate) {
  await ensureSeeded();
  const [settings, hoursSnap, blocksSnap, apptsSnap] = await Promise.all([
    getSettings(),
    db.collection('business_hours').get(),
    db.collection('blocked_slots').where('date', '>=', startDate).where('date', '<=', endDate).get(),
    db.collection('appointments').where('date', '>=', startDate).where('date', '<=', endDate).get()
  ]);

  const hoursMap = new Map();
  hoursSnap.forEach((doc) => {
    const d = doc.data();
    hoursMap.set(Number(d.day_of_week), d);
  });

  const blocksByDate = new Map();
  blocksSnap.forEach((doc) => {
    const d = { id: doc.id, ...doc.data() };
    if (!blocksByDate.has(d.date)) blocksByDate.set(d.date, []);
    blocksByDate.get(d.date).push(d);
  });

  const apptsByDate = new Map();
  apptsSnap.forEach((doc) => {
    const d = { id: doc.id, ...doc.data() };
    if (!apptsByDate.has(d.date)) apptsByDate.set(d.date, []);
    apptsByDate.get(d.date).push(d);
  });

  const { todayStr, minutesNow } = getBrazilNowInfo();
  return {
    todayStr,
    minutesNow,
    hoursMap,
    blocksByDate,
    apptsByDate,
    step: Math.max(15, Number(settings.slot_interval_minutes) || 30)
  };
}

async function getAvailableSlots(dateStr, durationMinutes = 30, options = {}) {
  if (!isValidDateStr(dateStr)) {
    return { open: false, reason: 'Data inválida', slots: [] };
  }
  const ctx = await loadAvailabilityContext(dateStr, dateStr);
  return computeSlotsForDate(dateStr, durationMinutes, ctx, options);
}

async function getCalendarAvailability(days = 21, durationMinutes = 30) {
  const { todayStr } = getBrazilNowInfo();
  const base = new Date(`${todayStr}T12:00:00`);
  const count = Math.min(45, Math.max(7, Number(days) || 21));

  const dates = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    dates.push({ date: `${y}-${m}-${day}`, weekday: d.getDay() });
  }

  const ctx = await loadAvailabilityContext(dates[0].date, dates[dates.length - 1].date);

  return dates.map(({ date, weekday }) => {
    const info = computeSlotsForDate(date, durationMinutes, ctx);
    return {
      date,
      weekday,
      open: info.open,
      available_count: info.slots.length,
      reason: info.open ? (info.slots.length === 0 ? 'Agenda lotada' : '') : info.reason
    };
  });
}

module.exports = {
  timeToMinutes,
  minutesToTime,
  isValidDateStr,
  getBrazilNowInfo,
  getAvailableSlots,
  getCalendarAvailability
};
