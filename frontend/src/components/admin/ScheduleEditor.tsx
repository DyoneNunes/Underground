'use client';

import { useCallback, useEffect, useState } from 'react';
import api, { getImageUrl } from '@/lib/api';
import { Professional, WorkDay } from '@/types';
import styles from './ScheduleEditor.module.css';

interface ScheduleEditorProps {
  siteId: string;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onOpenTeam: () => void;
}

type Day = Omit<WorkDay, 'slotDuration'>;
interface Week {
  slotDuration: number;
  days: Day[];
  dirty: boolean;
}

// Monday first, as the week is read in Brazil
const DAYS = [
  { dayOfWeek: 1, label: 'Segunda' },
  { dayOfWeek: 2, label: 'Terça' },
  { dayOfWeek: 3, label: 'Quarta' },
  { dayOfWeek: 4, label: 'Quinta' },
  { dayOfWeek: 5, label: 'Sexta' },
  { dayOfWeek: 6, label: 'Sábado' },
  { dayOfWeek: 0, label: 'Domingo' },
];

// Same list the API accepts (backend/src/lib/schedule.ts)
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360];

const durationLabel = (min: number) => {
  if (min < 60) return `${min} minutos`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h}h${min % 60}` : `${h} ${h === 1 ? 'hora' : 'horas'}`;
};

const toWeek = (saved: WorkDay[]): Week => ({
  slotDuration: saved[0]?.slotDuration ?? 60,
  dirty: false,
  days: DAYS.map(({ dayOfWeek }) => {
    const d = saved.find((s) => s.dayOfWeek === dayOfWeek);
    return {
      dayOfWeek,
      active: d?.active ?? false,
      startTime: d?.startTime ?? '10:00',
      endTime: d?.endTime ?? '19:00',
      breakStart: d?.breakStart ?? null,
      breakEnd: d?.breakEnd ?? null,
    };
  }),
});

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const clock = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** What the client will see on that day, or what is wrong with it. */
function previewDay(day: Day, duration: number): { slots: string[]; error?: string } {
  const { startTime, endTime, breakStart, breakEnd } = day;
  if (!startTime || !endTime) return { slots: [], error: 'Preencha o início e o fim.' };
  const start = minutes(startTime);
  const end = minutes(endTime);
  if (start >= end) return { slots: [], error: 'O fim precisa ser depois do início.' };

  let ranges = [[start, end]];
  if (breakStart !== null || breakEnd !== null) {
    if (!breakStart || !breakEnd) return { slots: [], error: 'Preencha o início e o fim da pausa.' };
    const from = minutes(breakStart);
    const to = minutes(breakEnd);
    if (from >= to || from < start || to > end) {
      return { slots: [], error: 'A pausa precisa ficar dentro do horário de atendimento.' };
    }
    ranges = [[start, from], [to, end]];
  }
  const slots: string[] = [];
  for (const [from, to] of ranges) {
    for (let m = from; m + duration <= to; m += duration) slots.push(clock(m));
  }
  return slots.length ? { slots } : { slots, error: 'Nenhum atendimento cabe nesse horário.' };
}

export function ScheduleEditor({ siteId, onNotify, onOpenTeam }: ScheduleEditorProps) {
  const [team, setTeam] = useState<Professional[] | null>(null);
  const [weeks, setWeeks] = useState<Record<string, Week>>({});
  const [selectedId, setSelectedId] = useState('');
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const token = localStorage.getItem('token') || undefined;
    const people = await api.getAllProfessionals(siteId, token);
    const schedules = await Promise.all(people.map((p) => api.getSchedule(p.id, token)));
    return {
      people,
      weeks: Object.fromEntries(people.map((p, i) => [p.id, toWeek(schedules[i])])),
    };
  }, [siteId]);

  const apply = useCallback((r: { people: Professional[]; weeks: Record<string, Week> }) => {
    setTeam(r.people);
    setWeeks(r.weeks);
    setSelectedId(r.people[0]?.id ?? '');
    setFailed(false);
  }, []);

  useEffect(() => {
    let active = true;
    load().then(
      (r) => active && apply(r),
      () => active && setFailed(true)
    );
    return () => {
      active = false;
    };
  }, [load, apply]);

  // Closing the page by accident would lose the draft
  const anyDirty = Object.values(weeks).some((w) => w.dirty);
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [anyDirty]);

  if (failed) {
    return (
      <div className={styles.notice} role="alert">
        <p>Não foi possível carregar os horários.</p>
        <button
          type="button"
          className="btn btn--outline"
          onClick={() => load().then(apply, () => setFailed(true))}
        >
          Tentar de novo
        </button>
      </div>
    );
  }
  if (!team) return <p className={styles.muted}>Carregando horários...</p>;
  if (team.length === 0) {
    return (
      <div className={styles.notice}>
        <p>Cadastre primeiro quem atende. Depois volte aqui para definir os horários.</p>
        <button type="button" className="btn btn--accent" onClick={onOpenTeam}>
          Abrir Equipe / Artistas
        </button>
      </div>
    );
  }

  const person = team.find((p) => p.id === selectedId) ?? team[0];
  const week = weeks[person.id];
  const previews = week.days.map((d) => previewDay(d, week.slotDuration));
  const hasError = week.days.some((d, i) => d.active && previews[i].error);
  const working = week.days.filter((d) => d.active);
  const activeDays = working.length;
  const hoursOf = (d: Day) => [d.startTime, d.endTime, d.breakStart, d.breakEnd].join();
  const daysDiffer = working.some((d) => hoursOf(d) !== hoursOf(working[0]));

  const change = (next: Partial<Week>) =>
    setWeeks((all) => ({ ...all, [person.id]: { ...all[person.id], ...next, dirty: true } }));
  const changeDay = (dayOfWeek: number, next: Partial<Day>) =>
    change({ days: week.days.map((d) => (d.dayOfWeek === dayOfWeek ? { ...d, ...next } : d)) });
  const copyDay = (from: Day) =>
    change({
      days: week.days.map((d) =>
        d.active ? { ...from, dayOfWeek: d.dayOfWeek, active: true } : d
      ),
    });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hasError || saving) return;
    setSaving(true);
    try {
      // A day that is off may hold a half-filled draft: it goes with safe hours
      const days = week.days.map((d, i) =>
        !d.active && previews[i].error
          ? { ...d, startTime: '10:00', endTime: '19:00', breakStart: null, breakEnd: null }
          : d
      );
      const saved = await api.saveSchedule(
        person.id,
        { slotDuration: week.slotDuration, days },
        localStorage.getItem('token') || undefined
      );
      setWeeks((all) => ({ ...all, [person.id]: toWeek(saved) }));
      onNotify(`Horários de ${person.name} salvos.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar horários', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.editor}>
      <div className={styles.team} role="group" aria-label="Profissional">
        {team.map((p) => {
          const w = weeks[p.id];
          const count = w.days.filter((d) => d.active).length;
          const photo = getImageUrl(p.imageUrl);
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={p.id === person.id}
              disabled={saving}
              className={`${styles.person} ${p.id === person.id ? styles.personActive : ''}`}
              onClick={() => setSelectedId(p.id)}
            >
              <span className={styles.photo}>
                {photo ? <img src={photo} alt="" /> : p.name.slice(0, 1).toUpperCase()}
              </span>
              <span className={styles.personText}>
                <span className={styles.personName}>{p.name}</span>
                <span className={styles.personState}>
                  {w.dirty
                    ? 'Alterações não salvas'
                    : count === 0
                      ? 'Sem horários'
                      : `${count} ${count === 1 ? 'dia' : 'dias'} por semana`}
                  {!p.active && ', inativo no site'}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <form className={styles.form} onSubmit={save} noValidate>
        <div className={styles.duration}>
          <label className="form-label" htmlFor="slot-duration">
            Duração de cada atendimento
          </label>
          <select
            id="slot-duration"
            className="form-input"
            value={week.slotDuration}
            onChange={(e) => change({ slotDuration: Number(e.target.value) })}
          >
            {DURATIONS.map((d) => (
              <option key={d} value={d}>
                {durationLabel(d)}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.days}>
          {DAYS.map(({ dayOfWeek, label }, i) => {
            const day = week.days[i];
            const { slots, error } = previews[i];
            const time = (field: 'startTime' | 'endTime' | 'breakStart' | 'breakEnd', name: string) => (
              <input
                type="time"
                aria-label={`${label}: ${name}`}
                className={`form-input ${styles.time}`}
                value={day[field] ?? ''}
                onChange={(e) => changeDay(dayOfWeek, { [field]: e.target.value })}
              />
            );
            return (
              <div key={dayOfWeek} className={styles.day}>
                <label className={styles.dayName}>
                  <input
                    type="checkbox"
                    checked={day.active}
                    onChange={(e) => changeDay(dayOfWeek, { active: e.target.checked })}
                  />
                  <span>{label}</span>
                </label>

                {!day.active ? (
                  <span className={styles.closed}>Não atende</span>
                ) : (
                  <div className={styles.dayBody}>
                    <div className={styles.hours}>
                      <span className={styles.range}>
                        {time('startTime', 'início')}
                        <span>às</span>
                        {time('endTime', 'fim')}
                      </span>
                      {day.breakStart === null && day.breakEnd === null ? (
                        <button
                          type="button"
                          className={styles.linkBtn}
                          onClick={() => changeDay(dayOfWeek, { breakStart: '12:00', breakEnd: '13:00' })}
                        >
                          Adicionar pausa
                        </button>
                      ) : (
                        <span className={styles.range}>
                          <span>Pausa</span>
                          {time('breakStart', 'início da pausa')}
                          <span>às</span>
                          {time('breakEnd', 'fim da pausa')}
                          <button
                            type="button"
                            className={styles.linkBtn}
                            aria-label={`${label}: remover pausa`}
                            onClick={() => changeDay(dayOfWeek, { breakStart: null, breakEnd: null })}
                          >
                            Remover pausa
                          </button>
                        </span>
                      )}
                    </div>
                    {error ? (
                      <p className={styles.error} role="alert">
                        {error}
                      </p>
                    ) : (
                      <p className={styles.preview}>O cliente vê: {slots.join(', ')}</p>
                    )}
                    {!error && daysDiffer && (
                      <button
                        type="button"
                        className={styles.linkBtn}
                        aria-label={`Copiar o horário de ${label} para os dias marcados`}
                        onClick={() => copyDay(day)}
                      >
                        Copiar para os dias marcados
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className={styles.saveBar}>
          <button
            type="submit"
            className="btn btn--accent"
            disabled={!week.dirty || hasError || saving}
          >
            {saving ? 'Salvando...' : 'Salvar horários'}
          </button>
          <span className={styles.muted} role="status">
            {hasError
              ? 'Corrija os dias com aviso para salvar.'
              : week.dirty
                ? activeDays === 0
                  ? 'Sem dias marcados, ninguém consegue agendar com esta pessoa.'
                  : 'Alterações não salvas'
                : ''}
          </span>
        </div>
      </form>
    </div>
  );
}
