'use client';

import React, { useRef } from 'react';
import { useRadio } from '@/contexts/RadioContext';
import { formatTime } from '@/lib/theme';
import { getSourceLabel } from '@/lib/radioMedia';
import {
  PlayIcon,
  PauseIcon,
  SkipBackIcon,
  SkipForwardIcon,
  VolumeIcon,
  VolumeMuteIcon,
  ChevronUpIcon,
  ChevronDownIcon,
} from './Icons';
import styles from './RadioPlayer.module.css';

export default function RadioPlayer() {
  const {
    tracks,
    currentTrack,
    currentSourceType,
    isPlaying,
    isOnAir,
    currentTime,
    duration,
    volume,
    dockOpen,
    setDockOpen,
    toggle,
    next,
    prev,
    setVolume,
  } = useRadio();

  const prevVolumeRef = useRef<number>(0.7);

  if (!isOnAir) return null;

  const hasTracks = tracks.length > 0;
  const canSkip = tracks.length > 1;
  const isSpotify = currentSourceType === 'spotify';
  const progress =
    duration > 0 && Number.isFinite(duration)
      ? Math.max(0, Math.min(1, currentTime / duration))
      : 0;

  const handleMuteToggle = () => {
    if (isSpotify) return;
    if (volume > 0) {
      prevVolumeRef.current = volume;
      setVolume(0);
    } else {
      setVolume(prevVolumeRef.current > 0 ? prevVolumeRef.current : 0.7);
    }
  };

  return (
    <div
      data-radio
      className={styles.player}
      role="region"
      aria-label="Rádio Underground 027 FM"
    >
      <div className={styles.liveTag} title={hasTracks ? 'Rádio no ar' : 'Sem faixas na fila'}>
        <span
          className={`${styles.liveDot} ${isPlaying ? styles.liveDotPlaying : ''}`}
          aria-hidden="true"
        />
        <span className={styles.liveCode}>027 FM</span>
      </div>

      <div className={styles.soundwave} aria-hidden="true">
        {[1, 2, 3, 4].map((bar) => (
          <span
            key={bar}
            className={`${styles.bar} ${isPlaying ? styles.barActive : ''}`}
            style={{ animationDelay: `${bar * 0.12}s` }}
          />
        ))}
      </div>

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.controlBtn}
          onClick={prev}
          disabled={!canSkip}
          aria-label="Faixa anterior"
        >
          <SkipBackIcon size={14} />
        </button>

        <button
          type="button"
          className={styles.playBtn}
          onClick={toggle}
          disabled={!hasTracks}
          aria-label={isPlaying ? 'Pausar rádio' : 'Tocar rádio'}
        >
          {isPlaying ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
        </button>

        <button
          type="button"
          className={styles.controlBtn}
          onClick={next}
          disabled={!canSkip}
          aria-label="Próxima faixa"
        >
          <SkipForwardIcon size={14} />
        </button>
      </div>

      <button
        type="button"
        className={styles.trackInfoBtn}
        disabled={!hasTracks}
        onClick={() => setDockOpen(!dockOpen)}
        aria-label={dockOpen ? 'Minimizar console da rádio' : 'Abrir console da rádio'}
        aria-expanded={dockOpen}
      >
        <div className={styles.trackRow}>
          <span className={styles.trackTitle}>
            {currentTrack ? currentTrack.title : 'Rádio em espera'}
          </span>
          {currentTrack && (
            <span className={styles.sourcePill}>
              {currentSourceType === 'youtube' ? 'YT' : getSourceLabel(currentSourceType)}
            </span>
          )}
        </div>
        <div className={styles.trackSubRow}>
          {currentTrack?.artist && (
            <span className={styles.trackArtist}>{currentTrack.artist}</span>
          )}
          {duration > 0 && (
            <span className={styles.trackTime}>
              {formatTime(currentTime)}/{formatTime(duration)}
            </span>
          )}
        </div>
      </button>

      {hasTracks && (
        <button
          type="button"
          className={styles.consoleBtn}
          onClick={() => setDockOpen(!dockOpen)}
          aria-label={dockOpen ? 'Minimizar console da rádio' : 'Abrir fila e player da rádio'}
          aria-expanded={dockOpen}
          title={dockOpen ? 'Minimizar console' : 'Abrir fila / player'}
        >
          {dockOpen ? <ChevronDownIcon size={14} /> : <ChevronUpIcon size={14} />}
        </button>
      )}

      <div className={styles.volumeControl}>
        <button
          type="button"
          className={styles.muteBtn}
          onClick={handleMuteToggle}
          disabled={isSpotify}
          aria-label={
            isSpotify
              ? 'Volume controlado pelo player do Spotify'
              : volume === 0
                ? 'Reativar som'
                : 'Silenciar rádio'
          }
          title={isSpotify ? 'Volume controlado pelo player do Spotify' : undefined}
        >
          {volume === 0 ? <VolumeMuteIcon size={14} /> : <VolumeIcon size={14} />}
        </button>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={volume}
          disabled={isSpotify}
          onChange={(e) => setVolume(parseFloat(e.target.value))}
          className={styles.volumeSlider}
          aria-label="Volume da rádio"
          title={isSpotify ? 'Volume controlado pelo player do Spotify' : 'Volume'}
        />
      </div>

      <div className={styles.progressTrack} aria-hidden="true">
        <div
          className={styles.progressFill}
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>
    </div>
  );
}
