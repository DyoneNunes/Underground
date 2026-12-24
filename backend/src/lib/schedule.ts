import type { WorkSchedule } from '@prisma/client';

export const SLOT_DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360];

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const toMinutes = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

const toTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

type DayHours = Pick<WorkSchedule, 'startTime' | 'endTime' | 'slotDuration' | 'breakStart' | 'breakEnd'>;

/** Start times offered on a day. After a break, counting restarts when the break ends. */
export function buildSlots(day: DayHours): string[] {
  const start = toMinutes(day.startTime);
  const end = toMinutes(day.endTime);
  const ranges =
    day.breakStart && day.breakEnd
      ? [[start, toMinutes(day.breakStart)], [toMinutes(day.breakEnd), end]]
      : [[start, end]];

  const slots: string[] = [];
  for (const [from, to] of ranges) {
    for (let m = from; m + day.slotDuration <= to; m += day.slotDuration) slots.push(toTime(m));
  }
  return slots;
}

/**
 * Slots still free. Compares by overlap and not by equality, so older bookings keep
 * blocking their time after the studio changes the duration.
 */
export function freeSlots(day: DayHours, bookedTimes: string[]): string[] {
  const booked = bookedTimes.map(toMinutes);
  return buildSlots(day).filter((slot) =>
    booked.every((b) => Math.abs(b - toMinutes(slot)) >= day.slotDuration)
  );
}

/** Parses YYYY-MM-DD as a UTC day (how appointment dates are stored); null when invalid. */
export function parseDay(value: unknown): Date | null {
  if (typeof value !== 'string' || !DAY_RE.test(value)) return null;
  const day = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value ? null : day;
}

/** Bookings start tomorrow, by the calendar of the studio and not of the server. */
export function isBookableDay(day: Date, now = new Date()): boolean {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now);
  return day.toISOString().slice(0, 10) > today;
}

export interface WeekDayInput {
  dayOfWeek: number;
  active: boolean;
  startTime: string;
  endTime: string;
  breakStart: string | null;
  breakEnd: string | null;
}

const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** Validates the whole week sent by the admin. */
export function parseWeek(body: any): { error: string } | { slotDuration: number; days: WeekDayInput[] } {
  const slotDuration = body?.slotDuration;
  if (!SLOT_DURATIONS.includes(slotDuration)) return { error: 'Duração do atendimento inválida' };
  if (!Array.isArray(body.days) || body.days.length !== 7) return { error: 'Envie os 7 dias da semana' };

  const days: WeekDayInput[] = [];
  for (const raw of body.days) {
    const dayOfWeek = raw?.dayOfWeek;
    if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6 || days.some((d) => d.dayOfWeek === dayOfWeek)) {
      return { error: 'Dia da semana inválido' };
    }
    const name = DAY_NAMES[dayOfWeek];
    const { startTime, endTime } = raw;
    const breakStart = raw.breakStart || null;
    const breakEnd = raw.breakEnd || null;
    const valid = (t: unknown) => typeof t === 'string' && TIME_RE.test(t);

    if (!valid(startTime) || !valid(endTime)) return { error: `${name}: preencha o início e o fim` };
    if (toMinutes(startTime) >= toMinutes(endTime)) return { error: `${name}: o fim precisa ser depois do início` };
    if (breakStart || breakEnd) {
      if (!valid(breakStart) || !valid(breakEnd)) return { error: `${name}: preencha o início e o fim da pausa` };
      if (
        toMinutes(breakStart) >= toMinutes(breakEnd) ||
        toMinutes(breakStart) < toMinutes(startTime) ||
        toMinutes(breakEnd) > toMinutes(endTime)
      ) {
        return { error: `${name}: a pausa precisa ficar dentro do horário de atendimento` };
      }
    }
    const day = { dayOfWeek, active: raw.active === true, startTime, endTime, breakStart, breakEnd };
    if (day.active && buildSlots({ ...day, slotDuration }).length === 0) {
      return { error: `${name}: nenhum atendimento cabe nesse horário` };
    }
    days.push(day);
  }
  return { slotDuration, days };
}
