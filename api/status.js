import { json, methodNotAllowed } from './_lib/http.js';
import { store } from './_lib/catalog.js';

const DAY_KEYS = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
const DAY_NAMES = { lun: 'lunes', mar: 'martes', mie: 'miércoles', jue: 'jueves', vie: 'viernes', sab: 'sábado', dom: 'domingo' };
const ORDER = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'];
const WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function toMinutes(hhmm) {
  const [h, m] = String(hhmm || '0:0').split(':').map(Number);
  return h * 60 + (m || 0);
}

function zonedNow(timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .formatToParts(new Date())
    .reduce((acc, part) => ({ ...acc, [part.type]: part.value }), {});
  return {
    dayIndex: WEEKDAY_INDEX[parts.weekday] ?? new Date().getDay(),
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

function slotLabel(slot) {
  return `${slot.open} a ${slot.close}`;
}

function humanSchedule(schedule) {
  return ORDER.map((key) => {
    const day = schedule?.[key];
    const closed = !day || day.closed || !Array.isArray(day.slots) || day.slots.length === 0;
    const name = DAY_NAMES[key].charAt(0).toUpperCase() + DAY_NAMES[key].slice(1);
    return { day: key, name, closed, hours: closed ? 'Cerrado' : day.slots.map(slotLabel).join(' y ') };
  });
}

export function computeStatus(schedule, timeZone) {
  const { dayIndex, minutes } = zonedNow(timeZone);
  const todayKey = DAY_KEYS[dayIndex];
  const today = schedule?.[todayKey] || { closed: true, slots: [] };
  const todaySlots = today.closed ? [] : today.slots || [];

  let open = false;
  let closesAt = null;
  for (const slot of todaySlots) {
    if (minutes >= toMinutes(slot.open) && minutes < toMinutes(slot.close)) {
      open = true;
      closesAt = slot.close;
      break;
    }
  }

  let nextOpening = null;
  if (open) {
    for (let offset = 1; offset <= 7 && !nextOpening; offset++) {
      const key = DAY_KEYS[(dayIndex + offset) % 7];
      const day = schedule?.[key];
      if (day && !day.closed && day.slots?.length) {
        nextOpening = { day: key, dayName: DAY_NAMES[key], time: day.slots[0].open, inDays: offset };
      }
    }
  } else {
    const laterToday = todaySlots
      .filter((slot) => toMinutes(slot.open) > minutes)
      .sort((a, b) => toMinutes(a.open) - toMinutes(b.open))[0];
    if (laterToday) {
      nextOpening = { day: todayKey, dayName: DAY_NAMES[todayKey], time: laterToday.open, inDays: 0 };
    } else {
      for (let offset = 1; offset <= 7 && !nextOpening; offset++) {
        const key = DAY_KEYS[(dayIndex + offset) % 7];
        const day = schedule?.[key];
        if (day && !day.closed && day.slots?.length) {
          nextOpening = { day: key, dayName: DAY_NAMES[key], time: day.slots[0].open, inDays: offset };
        }
      }
    }
  }

  let label;
  if (open) {
    label = `Abierto ahora · hasta las ${closesAt} hs`;
  } else if (nextOpening) {
    if (nextOpening.inDays === 0) label = `Cerrado · abrimos hoy a las ${nextOpening.time} hs`;
    else if (nextOpening.inDays === 1) label = `Cerrado · abrimos mañana a las ${nextOpening.time} hs`;
    else label = `Cerrado · abrimos el ${nextOpening.dayName} a las ${nextOpening.time} hs`;
  } else {
    label = 'Cerrado por el momento';
  }

  return {
    open,
    label,
    closesAt,
    nextOpening,
    today: { day: todayKey, name: DAY_NAMES[todayKey], closed: Boolean(today.closed), slots: todaySlots },
    schedule: humanSchedule(schedule),
    timezone: timeZone,
    checkedAt: new Date().toISOString(),
  };
}

export default function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    const status = computeStatus(store.schedule, store.timezone);
    return json(res, 200, { ok: true, ...status }, { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' });
  } catch (err) {
    console.error('[status] Error:', err);
    return json(res, 500, { ok: false, error: 'No pudimos calcular el horario de atención.' });
  }
}
