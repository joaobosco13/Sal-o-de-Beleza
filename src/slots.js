const { db, getSettingsMap } = require('./db');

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

function getAvailableSlots(dateStr, durationMinutes = 30, options = {}) {
  const { excludeAppointmentId = null, allowPast = false } = options;

  if (!isValidDateStr(dateStr)) {
    return { open: false, reason: 'Data inválida', slots: [] };
  }

  const { todayStr, minutesNow } = getBrazilNowInfo();
  if (!allowPast && dateStr < todayStr) {
    return { open: false, reason: 'Data anterior a hoje', slots: [] };
  }

  const weekday = new Date(`${dateStr}T12:00:00`).getDay();
  const hours = db.prepare('SELECT * FROM business_hours WHERE day_of_week = ?').get(weekday);
  if (!hours || !hours.is_open) {
    return { open: false, reason: 'Salão fechado neste dia da semana', slots: [] };
  }

  const blocks = db.prepare('SELECT * FROM blocked_slots WHERE date = ?').all(dateStr);
  const fullDayBlock = blocks.find((b) => b.all_day === 1);
  if (fullDayBlock) {
    return {
      open: false,
      reason: fullDayBlock.reason || 'Agenda fechada nesta data',
      slots: []
    };
  }

  const settings = getSettingsMap();
  const step = Math.max(15, Number(settings.slot_interval_minutes) || 30);
  const duration = Math.max(15, Number(durationMinutes) || 30);

  const openMin = timeToMinutes(hours.open_time);
  const closeMin = timeToMinutes(hours.close_time);
  const breakStart = timeToMinutes(hours.break_start);
  const breakEnd = timeToMinutes(hours.break_end);

  if (openMin === null || closeMin === null || openMin >= closeMin) {
    return { open: false, reason: 'Expediente não configurado', slots: [] };
  }

  const occupiedRows = excludeAppointmentId
    ? db
        .prepare(
          `SELECT id, start_time, end_time FROM appointments
           WHERE date = ? AND status IN ('pending', 'confirmed', 'in_progress') AND id != ?`
        )
        .all(dateStr, excludeAppointmentId)
    : db
        .prepare(
          `SELECT id, start_time, end_time FROM appointments
           WHERE date = ? AND status IN ('pending', 'confirmed', 'in_progress')`
        )
        .all(dateStr);

  const occupied = occupiedRows
    .map((r) => ({ start: timeToMinutes(r.start_time), end: timeToMinutes(r.end_time) }))
    .filter((r) => r.start !== null && r.end !== null);

  const partialBlocks = blocks
    .filter((b) => b.all_day === 0 && b.start_time && b.end_time)
    .map((b) => ({ start: timeToMinutes(b.start_time), end: timeToMinutes(b.end_time) }))
    .filter((b) => b.start !== null && b.end !== null);

  const slots = [];
  for (let start = openMin; start + duration <= closeMin; start += step) {
    const end = start + duration;

    // Skip past slots for today (15-min lead buffer)
    if (!allowPast && dateStr === todayStr && start < minutesNow + 15) {
      continue;
    }

    // Skip lunch/break overlap
    if (breakStart !== null && breakEnd !== null && breakStart < breakEnd) {
      if (intervalsOverlap(start, end, breakStart, breakEnd)) continue;
    }

    // Skip partial blocks
    if (partialBlocks.some((b) => intervalsOverlap(start, end, b.start, b.end))) {
      continue;
    }

    // Skip existing pending/confirmed appointments
    if (occupied.some((o) => intervalsOverlap(start, end, o.start, o.end))) {
      continue;
    }

    slots.push({
      start_time: minutesToTime(start),
      end_time: minutesToTime(end)
    });
  }

  return {
    open: true,
    hours: {
      open_time: hours.open_time,
      close_time: hours.close_time,
      break_start: hours.break_start,
      break_end: hours.break_end
    },
    slots
  };
}

function getCalendarAvailability(days = 28, durationMinutes = 30) {
  const { todayStr } = getBrazilNowInfo();
  const base = new Date(`${todayStr}T12:00:00`);
  const count = Math.min(60, Math.max(7, Number(days) || 28));
  const result = [];

  for (let i = 0; i < count; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const dateStr = `${y}-${m}-${day}`;
    const info = getAvailableSlots(dateStr, durationMinutes);
    result.push({
      date: dateStr,
      weekday: d.getDay(),
      open: info.open,
      available_count: info.slots.length,
      reason: info.open ? (info.slots.length === 0 ? 'Agenda lotada' : '') : info.reason
    });
  }

  return result;
}

module.exports = {
  timeToMinutes,
  minutesToTime,
  isValidDateStr,
  getBrazilNowInfo,
  getAvailableSlots,
  getCalendarAvailability
};
