'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircleIcon,
  ArrowRightIcon,
  ChevronDownIcon,
} from '@/components/shared/Icons';
import {
  MANUAL_CHAPTERS,
  ManualAudience,
  ManualTarget,
  ManualTopic,
} from './manualContent';
import styles from './AdminManual.module.css';

interface AdminManualProps {
  isSuper: boolean;
  hasStore: boolean;
  hasStudio: boolean;
  tabLabels: Partial<Record<ManualTarget, string>>;
  /** `unit` says which kind of unit the topic is about, so the right one gets selected. */
  onOpen: (target: ManualTarget, unit?: 'store' | 'studio') => void;
}

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const topicText = (t: ManualTopic) =>
  normalize(
    [t.title, t.intro, ...(t.steps || []), ...(t.points || []), t.warning]
      .filter(Boolean)
      .join(' ')
      .replace(/\*\*/g, '')
  );

function Rich({ text }: { text: string }) {
  return text
    .split('**')
    .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

export function AdminManual({ isSuper, hasStore, hasStudio, tabLabels, onOpen }: AdminManualProps) {
  const [query, setQuery] = useState('');

  const chapters = useMemo(() => {
    const allowed = (audience?: ManualAudience) =>
      !audience ||
      (audience === 'super' && isSuper) ||
      (audience === 'store' && hasStore) ||
      (audience === 'studio' && hasStudio);
    return MANUAL_CHAPTERS.filter((c) => allowed(c.audience))
      .map((c) => ({ ...c, topics: c.topics.filter((t) => allowed(t.audience)) }))
      .filter((c) => c.topics.length > 0);
  }, [isSuper, hasStore, hasStudio]);

  const words = normalize(query).split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const visible = searching
    ? chapters
        .map((c) => ({
          ...c,
          topics: c.topics.filter((t) => {
            const text = `${normalize(c.title)} ${topicText(t)}`;
            return words.every((w) => text.includes(w));
          }),
        }))
        .filter((c) => c.topics.length > 0)
    : chapters;
  const found = visible.reduce((sum, c) => sum + c.topics.length, 0);

  const goTo = (id: string) => {
    const el = document.getElementById(`manual-${id}`);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    el?.focus({ preventScroll: true });
  };

  return (
    <div className={styles.manual}>
      <div className={styles.search}>
        <label className={styles.searchLabel} htmlFor="manual-search">
          O que você quer fazer?
        </label>
        <input
          id="manual-search"
          type="search"
          className="form-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ex: trocar foto, WhatsApp, senha"
          autoComplete="off"
        />
        <p className={styles.searchStatus} role="status">
          {searching
            ? found === 0
              ? 'Nada encontrado. Tente outra palavra, como “foto” ou “preço”.'
              : `${found} ${found === 1 ? 'resposta encontrada' : 'respostas encontradas'}`
            : ''}
        </p>
      </div>

      <div className={styles.layout}>
        {!searching && (
          <nav className={styles.index} aria-label="Assuntos do manual">
            {chapters.map((c) => (
              <button key={c.id} type="button" className={styles.indexItem} onClick={() => goTo(c.id)}>
                {c.title}
              </button>
            ))}
          </nav>
        )}

        <div className={styles.chapters}>
          {visible.map((chapter) => (
            <section
              key={chapter.id}
              id={`manual-${chapter.id}`}
              tabIndex={-1}
              className={styles.chapter}
              aria-labelledby={`manual-${chapter.id}-title`}
            >
              <h2 id={`manual-${chapter.id}-title`} className={styles.chapterTitle}>
                {chapter.title}
              </h2>
              <p className={styles.chapterSummary}>{chapter.summary}</p>

              <div className={styles.topics}>
                {chapter.topics.map((topic) => {
                  const audience = topic.audience ?? chapter.audience;
                  const unit = audience === 'store' || audience === 'studio' ? audience : undefined;
                  const label = topic.target && tabLabels[topic.target];
                  return (
                    <details
                      // Remounts when search starts or ends, so results open by themselves
                      key={`${topic.id}-${searching}`}
                      className={styles.topic}
                      open={searching && found <= 3 ? true : undefined}
                    >
                      <summary className={styles.topicHead}>
                        <span>{topic.title}</span>
                        <ChevronDownIcon size={18} className={styles.topicChevron} />
                      </summary>
                      <div className={styles.topicBody}>
                        {topic.intro && (
                          <p>
                            <Rich text={topic.intro} />
                          </p>
                        )}
                        {topic.steps && (
                          <ol className={styles.steps}>
                            {topic.steps.map((s) => (
                              <li key={s}>
                                <span>
                                  <Rich text={s} />
                                </span>
                              </li>
                            ))}
                          </ol>
                        )}
                        {topic.points && (
                          <ul className={styles.points}>
                            {topic.points.map((p) => (
                              <li key={p}>
                                <Rich text={p} />
                              </li>
                            ))}
                          </ul>
                        )}
                        {topic.warning && (
                          <p className={styles.warning}>
                            <AlertCircleIcon size={18} className={styles.warningIcon} />
                            <span>
                              <Rich text={topic.warning} />
                            </span>
                          </p>
                        )}
                        {topic.target && label && (
                          <button
                            type="button"
                            className={styles.openBtn}
                            onClick={() => onOpen(topic.target!, unit)}
                          >
                            <span>Abrir {label}</span>
                            <ArrowRightIcon size={16} />
                          </button>
                        )}
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
