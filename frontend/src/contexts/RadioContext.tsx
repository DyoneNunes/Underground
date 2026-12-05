'use client';

import React, {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  useCallback,
} from 'react';
import { RadioSourceType, RadioTrack } from '@/types';
import api from '@/lib/api';
import {
  detectTrackSourceType,
  getSourceLabel,
  parseSpotifyUrl,
  parseYouTubeUrl,
} from '@/lib/radioMedia';
import {
  RadioIcon,
  XIcon,
  ExternalLinkIcon,
  SkipBackIcon,
  SkipForwardIcon,
  PlayIcon,
  PauseIcon,
  AlertCircleIcon,
} from '@/components/shared/Icons';
import dockStyles from '@/components/shared/RadioDock.module.css';

interface YTPlayerEvent {
  data: number;
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  loadVideoById: (videoId: string) => void;
  cueVideoById: (videoId: string) => void;
  loadPlaylist: (opts: { list: string; listType: 'playlist' }) => void;
  cuePlaylist: (opts: { list: string; listType: 'playlist' }) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      height?: string | number;
      width?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: YTPlayerEvent) => void;
        onError?: () => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
  };
}

interface SpotifyPlaybackUpdateEvent {
  data: {
    isPaused: boolean;
    position: number;
    duration: number;
  };
}

interface SpotifyEmbedController {
  loadUri: (uri: string) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  addListener: (
    event: 'playback_update' | 'ready',
    callback: (e: SpotifyPlaybackUpdateEvent) => void
  ) => void;
  destroy?: () => void;
}

interface SpotifyIFrameAPI {
  createController: (
    element: HTMLElement,
    options: { uri: string; width?: string | number; height?: string | number },
    callback: (controller: SpotifyEmbedController) => void
  ) => void;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
    onSpotifyIframeApiReady?: (api: SpotifyIFrameAPI) => void;
  }
}

interface RadioContextType {
  tracks: RadioTrack[];
  currentTrack: RadioTrack | null;
  currentIndex: number;
  currentSourceType: RadioSourceType;
  isPlaying: boolean;
  isOnAir: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  playbackNotice: string | null;
  dockOpen: boolean;
  setDockOpen: (open: boolean) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  selectTrack: (index: number) => void;
  setVolume: (v: number) => void;
}

const RadioContext = createContext<RadioContextType | null>(null);

export function useRadio() {
  const ctx = useContext(RadioContext);
  if (!ctx) throw new Error('useRadio must be used within RadioProvider');
  return ctx;
}

export function RadioProvider({ children }: { children: React.ReactNode }) {
  const [tracks, setTracks] = useState<RadioTrack[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isOnAir, setIsOnAir] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.7);
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null);
  const [dockOpen, setDockOpen] = useState(false);

  const [ytApiReady, setYtApiReady] = useState(false);
  const [spotifyApiReady, setSpotifyApiReady] = useState(false);
  const [spotifyFallback, setSpotifyFallback] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const ytLoadedKeyRef = useRef<string | null>(null);

  const spotifyHostRef = useRef<HTMLDivElement | null>(null);
  const spotifyApiRef = useRef<SpotifyIFrameAPI | null>(null);
  const spotifyControllerRef = useRef<SpotifyEmbedController | null>(null);
  const spotifyLoadedUriRef = useRef<string | null>(null);

  const tracksRef = useRef<RadioTrack[]>([]);
  const currentIndexRef = useRef(0);
  const wantPlayRef = useRef(false);
  const volumeRef = useRef(0.7);
  const isOnAirRef = useRef(true);

  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    isOnAirRef.current = isOnAir;
  }, [isOnAir]);

  const currentTrack = tracks[currentIndex] || null;
  const currentSourceType = detectTrackSourceType(currentTrack);
  const hasYouTubeTrack = tracks.some((t) => detectTrackSourceType(t) === 'youtube');
  const hasSpotifyTrack = tracks.some((t) => detectTrackSourceType(t) === 'spotify');
  const currentSpotifyParsed =
    currentSourceType === 'spotify' && currentTrack
      ? parseSpotifyUrl(currentTrack.audioUrl)
      : null;

  const pauseOtherEngines = useCallback((activeType: RadioSourceType | 'none') => {
    if (activeType !== 'audio' && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    if (activeType !== 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.pauseVideo();
      } catch {
        /* ignore YT cleanup races */
      }
    }
    if (activeType !== 'spotify' && spotifyControllerRef.current) {
      try {
        spotifyControllerRef.current.pause();
      } catch {
        /* ignore Spotify embed pause races */
      }
    }
  }, []);

  const advanceToNextTrack = useCallback(() => {
    const list = tracksRef.current;
    if (list.length > 1) {
      wantPlayRef.current = true;
      setCurrentTime(0);
      setDuration(0);
      setCurrentIndex((prev) => (prev + 1) % list.length);
    } else {
      wantPlayRef.current = false;
      setIsPlaying(false);
    }
  }, []);

  const loadRadioData = useCallback(async () => {
    try {
      const [tracksData, configData] = await Promise.all([
        api.getRadioTracks().catch(() => []),
        api.getRadioConfig().catch(() => ({ isOnAir: true })),
      ]);
      const nextOnAir = configData.isOnAir !== false;

      setTracks(tracksData);
      setCurrentIndex((prev) =>
        tracksData.length === 0 ? 0 : Math.min(prev, tracksData.length - 1)
      );
      setIsOnAir(nextOnAir);

      if (!nextOnAir) {
        wantPlayRef.current = false;
        pauseOtherEngines('none');
        setIsPlaying(false);
      }
    } catch (err) {
      console.error('Failed to load radio data:', err);
    }
  }, [pauseOtherEngines]);

  // Initial load + periodic polling for On Air status sync
  useEffect(() => {
    let active = true;
    const sync = () => {
      if (active) void loadRadioData();
    };
    void Promise.resolve().then(sync);
    const interval = setInterval(sync, 15000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [loadRadioData]);

  // Engine 1: HTMLAudioElement lifecycle
  useEffect(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.volume = volumeRef.current;
    }

    const audio = audioRef.current;

    const handleTimeUpdate = () => setCurrentTime(audio.currentTime);
    const handleLoadedMetadata = () => setDuration(audio.duration);
    const handleEnded = () => advanceToNextTrack();
    const handlePlay = () => {
      setPlaybackNotice(null);
      setIsPlaying(true);
    };
    const handlePause = () => {
      const activeTrack = tracksRef.current[currentIndexRef.current];
      if (detectTrackSourceType(activeTrack || null) === 'audio') {
        setIsPlaying(false);
      }
    };
    const handleError = (e: Event) => {
      const activeTrack = tracksRef.current[currentIndexRef.current];
      if (detectTrackSourceType(activeTrack || null) !== 'audio') return;
      console.warn('Radio audio error, skipping to next track:', e);
      setIsPlaying(false);
      setPlaybackNotice('Não foi possível reproduzir esta faixa de áudio.');
      if (tracksRef.current.length > 1) {
        setTimeout(() => advanceToNextTrack(), 1200);
      }
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('error', handleError);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('error', handleError);
    };
  }, [advanceToNextTrack]);

  // Engine 1: Load MP3/audio track when active
  useEffect(() => {
    if (!isOnAir || !currentTrack || currentSourceType !== 'audio') return;
    if (!audioRef.current || !currentTrack.audioUrl) return;

    pauseOtherEngines('audio');

    const baseUrl =
      process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://localhost:3006';
    const targetSrc = currentTrack.audioUrl.startsWith('http')
      ? currentTrack.audioUrl
      : `${baseUrl}${currentTrack.audioUrl}`;

    if (audioRef.current.src !== targetSrc) {
      audioRef.current.src = targetSrc;
      if (wantPlayRef.current) {
        audioRef.current.play().catch((err) => {
          console.warn('Autoplay prevented or playback error:', err);
          wantPlayRef.current = false;
          setIsPlaying(false);
        });
      }
    }
  }, [currentTrack, currentSourceType, isOnAir, pauseOtherEngines]);

  // Engine 2: Load YouTube IFrame API script on demand
  useEffect(() => {
    if (!hasYouTubeTrack || typeof window === 'undefined') return;
    if (window.YT?.Player) {
      void Promise.resolve().then(() => setYtApiReady(true));
      return;
    }

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      setYtApiReady(true);
    };

    if (!document.getElementById('ut-youtube-iframe-api')) {
      const script = document.createElement('script');
      script.id = 'ut-youtube-iframe-api';
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  }, [hasYouTubeTrack]);

  // Engine 2: Control YouTube Player for YouTube tracks
  useEffect(() => {
    if (!isOnAir || !ytApiReady || !currentTrack || currentSourceType !== 'youtube') return;
    if (!ytHostRef.current || !window.YT?.Player) return;

    pauseOtherEngines('youtube');

    const parsed = parseYouTubeUrl(currentTrack.audioUrl);
    if (!parsed) {
      void Promise.resolve().then(() => {
        setPlaybackNotice('Link do YouTube inválido para reprodução.');
        setIsPlaying(false);
      });
      return;
    }

    const loadIntoPlayer = (player: YTPlayerInstance, shouldAutoplay: boolean) => {
      try {
        player.setVolume(Math.round(volumeRef.current * 100));
        if (volumeRef.current === 0) player.mute();
        else player.unMute();

        if (parsed.videoId) {
          if (shouldAutoplay) player.loadVideoById(parsed.videoId);
          else player.cueVideoById(parsed.videoId);
        } else if (parsed.playlistId) {
          if (shouldAutoplay) {
            player.loadPlaylist({ list: parsed.playlistId, listType: 'playlist' });
          } else {
            player.cuePlaylist({ list: parsed.playlistId, listType: 'playlist' });
          }
        }
      } catch {
        setPlaybackNotice('Não foi possível carregar este vídeo do YouTube.');
      }
    };

    const trackKey = `${currentTrack.id}:${parsed.canonicalUrl}`;

    if (!ytPlayerRef.current) {
      ytLoadedKeyRef.current = trackKey;
      ytPlayerRef.current = new window.YT.Player(ytHostRef.current, {
        height: '200',
        width: '200',
        playerVars: {
          autoplay: wantPlayRef.current ? 1 : 0,
          controls: 0,
          playsinline: 1,
          rel: 0,
        },
        events: {
          onReady: () => {
            ytReadyRef.current = true;
            if (ytPlayerRef.current) {
              loadIntoPlayer(ytPlayerRef.current, wantPlayRef.current);
            }
          },
          onStateChange: (event) => {
            const state = event.data;
            const ytStates = window.YT?.PlayerState;
            const PLAYING = ytStates?.PLAYING ?? 1;
            const PAUSED = ytStates?.PAUSED ?? 2;
            const ENDED = ytStates?.ENDED ?? 0;

            if (state === PLAYING) {
              setPlaybackNotice(null);
              setIsPlaying(true);
            } else if (state === PAUSED) {
              const active = tracksRef.current[currentIndexRef.current];
              if (detectTrackSourceType(active || null) === 'youtube') {
                setIsPlaying(false);
              }
            } else if (state === ENDED) {
              advanceToNextTrack();
            }
          },
          onError: () => {
            setIsPlaying(false);
            setPlaybackNotice(
              'Este vídeo do YouTube não permite reprodução incorporada.'
            );
            if (tracksRef.current.length > 1) {
              setTimeout(() => advanceToNextTrack(), 1500);
            }
          },
        },
      });
    } else if (ytReadyRef.current && ytLoadedKeyRef.current !== trackKey) {
      ytLoadedKeyRef.current = trackKey;
      loadIntoPlayer(ytPlayerRef.current, wantPlayRef.current);
    }
  }, [currentTrack, currentSourceType, ytApiReady, isOnAir, pauseOtherEngines, advanceToNextTrack]);

  // Engine 2: Poll YouTube current time & duration while playing
  useEffect(() => {
    if (currentSourceType !== 'youtube' || !isPlaying) return;
    const timer = setInterval(() => {
      if (!ytPlayerRef.current || !ytReadyRef.current) return;
      try {
        const pos = ytPlayerRef.current.getCurrentTime();
        const dur = ytPlayerRef.current.getDuration();
        if (Number.isFinite(pos)) setCurrentTime(pos);
        if (Number.isFinite(dur) && dur > 0) setDuration(dur);
      } catch {
        /* ignore YT time polling while loading */
      }
    }, 500);
    return () => clearInterval(timer);
  }, [currentSourceType, isPlaying]);

  // Engine 3: Load Spotify IFrame API script on demand
  useEffect(() => {
    if (!hasSpotifyTrack || typeof window === 'undefined') return;
    if (spotifyApiRef.current) {
      void Promise.resolve().then(() => setSpotifyApiReady(true));
      return;
    }

    const prevCallback = window.onSpotifyIframeApiReady;
    window.onSpotifyIframeApiReady = (IFrameAPI) => {
      prevCallback?.(IFrameAPI);
      spotifyApiRef.current = IFrameAPI;
      setSpotifyApiReady(true);
      setSpotifyFallback(false);
    };

    if (!document.getElementById('ut-spotify-iframe-api')) {
      const script = document.createElement('script');
      script.id = 'ut-spotify-iframe-api';
      script.src = 'https://open.spotify.com/embed/iframe-api/v1';
      script.async = true;
      script.onerror = () => setSpotifyFallback(true);
      document.head.appendChild(script);
    }

    const fallbackTimer = setTimeout(() => {
      if (!spotifyApiRef.current) {
        setSpotifyFallback(true);
      }
    }, 4500);

    return () => clearTimeout(fallbackTimer);
  }, [hasSpotifyTrack]);

  // Engine 3: Create / update Spotify Embed Controller when active track is Spotify
  useEffect(() => {
    if (!isOnAir || !spotifyApiReady || !currentTrack || currentSourceType !== 'spotify') {
      return;
    }
    if (!spotifyHostRef.current || !spotifyApiRef.current) return;

    pauseOtherEngines('spotify');

    const parsed = parseSpotifyUrl(currentTrack.audioUrl);
    if (!parsed) {
      void Promise.resolve().then(() => {
        setPlaybackNotice('Link do Spotify inválido.');
        setIsPlaying(false);
      });
      return;
    }

    if (!spotifyControllerRef.current) {
      spotifyLoadedUriRef.current = parsed.uri;
      spotifyApiRef.current.createController(
        spotifyHostRef.current,
        { uri: parsed.uri, width: '100%', height: 152 },
        (controller) => {
          spotifyControllerRef.current = controller;
          controller.addListener('playback_update', (e) => {
            const active = tracksRef.current[currentIndexRef.current];
            if (detectTrackSourceType(active || null) !== 'spotify') return;
            setIsPlaying(!e.data.isPaused);
            if (Number.isFinite(e.data.position)) {
              setCurrentTime(e.data.position / 1000);
            }
            if (Number.isFinite(e.data.duration) && e.data.duration > 0) {
              setDuration(e.data.duration / 1000);
            }
          });
          if (wantPlayRef.current) {
            try {
              controller.play();
            } catch {
              /* Spotify requires direct click in some browsers */
            }
          }
        }
      );
    } else if (spotifyLoadedUriRef.current !== parsed.uri) {
      spotifyLoadedUriRef.current = parsed.uri;
      spotifyControllerRef.current.loadUri(parsed.uri);
      if (wantPlayRef.current) {
        try {
          spotifyControllerRef.current.play();
        } catch {
          /* ignore */
        }
      }
    }
  }, [currentTrack, currentSourceType, spotifyApiReady, isOnAir, pauseOtherEngines]);

  const play = useCallback(() => {
    if (!isOnAirRef.current || tracksRef.current.length === 0) return;
    const active = tracksRef.current[currentIndexRef.current];
    if (!active) return;

    const sourceType = detectTrackSourceType(active);
    wantPlayRef.current = true;
    setPlaybackNotice(null);
    pauseOtherEngines(sourceType);

    if (sourceType === 'audio') {
      audioRef.current
        ?.play()
        .then(() => setIsPlaying(true))
        .catch((err) => {
          console.warn('Play request blocked by browser policy:', err);
          wantPlayRef.current = false;
          setIsPlaying(false);
        });
    } else if (sourceType === 'youtube') {
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.playVideo();
          setIsPlaying(true);
        } catch {
          setPlaybackNotice('Clique novamente para iniciar o áudio do YouTube.');
        }
      }
    } else if (sourceType === 'spotify') {
      setDockOpen(true);
      try {
        spotifyControllerRef.current?.play();
      } catch {
        /* fallback: dock is open so user can press Play directly in Spotify widget */
      }
    }
  }, [pauseOtherEngines]);

  const pause = useCallback(() => {
    wantPlayRef.current = false;
    pauseOtherEngines('none');
    setIsPlaying(false);
  }, [pauseOtherEngines]);

  const toggle = useCallback(() => {
    if (isPlaying) {
      pause();
    } else {
      play();
    }
  }, [isPlaying, play, pause]);

  const selectTrack = useCallback(
    (index: number) => {
      const list = tracksRef.current;
      if (index < 0 || index >= list.length) return;
      const target = list[index];
      const nextType = detectTrackSourceType(target);
      wantPlayRef.current = true;
      setPlaybackNotice(null);
      setCurrentTime(0);
      setDuration(0);
      setCurrentIndex(index);
      if (nextType === 'spotify') {
        setDockOpen(true);
      }
    },
    []
  );

  const next = useCallback(() => {
    const list = tracksRef.current;
    if (list.length === 0) return;
    const nextIdx = (currentIndexRef.current + 1) % list.length;
    const nextType = detectTrackSourceType(list[nextIdx]);
    setPlaybackNotice(null);
    setCurrentTime(0);
    setDuration(0);
    setCurrentIndex(nextIdx);
    if (nextType === 'spotify' && (wantPlayRef.current || isPlaying)) {
      setDockOpen(true);
    }
  }, [isPlaying]);

  const prev = useCallback(() => {
    const list = tracksRef.current;
    if (list.length === 0) return;
    const prevIdx = (currentIndexRef.current - 1 + list.length) % list.length;
    const prevType = detectTrackSourceType(list[prevIdx]);
    setPlaybackNotice(null);
    setCurrentTime(0);
    setDuration(0);
    setCurrentIndex(prevIdx);
    if (prevType === 'spotify' && (wantPlayRef.current || isPlaying)) {
      setDockOpen(true);
    }
  }, [isPlaying]);

  const setVolume = useCallback((v: number) => {
    volumeRef.current = v;
    setVolumeState(v);
    if (audioRef.current) audioRef.current.volume = v;
    if (ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.setVolume(Math.round(v * 100));
        if (v === 0) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
      } catch {
        /* ignore */
      }
    }
  }, []);

  const showDockShell = isOnAir && tracks.length > 0;
  const externalLink =
    currentTrack && (currentSourceType === 'youtube' || currentSourceType === 'spotify')
      ? currentTrack.audioUrl
      : null;

  return (
    <RadioContext.Provider
      value={{
        tracks,
        currentTrack,
        currentIndex,
        currentSourceType,
        isPlaying,
        isOnAir,
        currentTime,
        duration,
        volume,
        playbackNotice,
        dockOpen,
        setDockOpen,
        play,
        pause,
        toggle,
        next,
        prev,
        selectTrack,
        setVolume,
      }}
    >
      {children}

      {/* Hidden persistent YouTube IFrame Player host */}
      {isOnAir && hasYouTubeTrack && (
        <div className={dockStyles.ytHiddenHost} aria-hidden="true">
          <div ref={ytHostRef} />
        </div>
      )}

      {/* Persistent 027 FM Radio Console Dock (kept mounted so Spotify keeps playing when collapsed) */}
      {showDockShell && (
        <aside
          className={dockOpen ? dockStyles.dock : dockStyles.dockCollapsed}
          aria-label="Console da Rádio Underground 027 FM"
          aria-hidden={!dockOpen}
        >
          <div className={dockStyles.dockHeader}>
            <div className={dockStyles.dockTitleRow}>
              <RadioIcon size={15} className={dockStyles.dockIcon} />
              <span className={dockStyles.dockTitle}>027 FM · CONSOLE</span>
              <span className={dockStyles.dockSourceBadge}>
                {getSourceLabel(currentSourceType)}
              </span>
            </div>

            <div className={dockStyles.dockHeaderActions}>
              {externalLink && (
                <a
                  href={externalLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={dockStyles.dockIconBtn}
                  aria-label={`Abrir no ${
                    currentSourceType === 'youtube' ? 'YouTube' : 'Spotify'
                  }`}
                  title={`Abrir no ${
                    currentSourceType === 'youtube' ? 'YouTube' : 'Spotify'
                  }`}
                >
                  <ExternalLinkIcon size={14} />
                </a>
              )}
              <button
                type="button"
                className={dockStyles.dockIconBtn}
                onClick={() => setDockOpen(false)}
                aria-label="Minimizar console da rádio"
                title="Minimizar"
              >
                <XIcon size={14} />
              </button>
            </div>
          </div>

          {currentTrack && (
            <div className={dockStyles.nowPlayingBar}>
              <div className={dockStyles.nowPlayingMeta}>
                <div className={dockStyles.nowPlayingTitle}>{currentTrack.title}</div>
                {currentTrack.artist && (
                  <div className={dockStyles.nowPlayingArtist}>{currentTrack.artist}</div>
                )}
              </div>

              <div className={dockStyles.nowPlayingControls}>
                <button
                  type="button"
                  className={dockStyles.dockIconBtn}
                  onClick={prev}
                  disabled={tracks.length <= 1}
                  aria-label="Faixa anterior"
                >
                  <SkipBackIcon size={13} />
                </button>
                <button
                  type="button"
                  className={dockStyles.dockPlayBtn}
                  onClick={toggle}
                  aria-label={isPlaying ? 'Pausar' : 'Tocar'}
                >
                  {isPlaying ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
                </button>
                <button
                  type="button"
                  className={dockStyles.dockIconBtn}
                  onClick={next}
                  disabled={tracks.length <= 1}
                  aria-label="Próxima faixa"
                >
                  <SkipForwardIcon size={13} />
                </button>
              </div>
            </div>
          )}

          {hasSpotifyTrack && (
            <div
              className={
                currentSourceType === 'spotify'
                  ? dockStyles.spotifyStage
                  : dockStyles.spotifyStageHidden
              }
            >
              {spotifyFallback && currentSpotifyParsed ? (
                <iframe
                  src={currentSpotifyParsed.embedUrl}
                  className={dockStyles.spotifyFallbackIframe}
                  allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                  loading="lazy"
                  title={currentTrack?.title || 'Player Spotify'}
                />
              ) : (
                <div ref={spotifyHostRef} className={dockStyles.spotifyHost} />
              )}
              <p className={dockStyles.spotifyHint}>
                No Spotify, contas conectadas no navegador tocam a faixa completa; visitantes ouvem prévia de 30s.
              </p>
            </div>
          )}

          {playbackNotice && (
            <div className={dockStyles.noticeBar} role="status">
              <AlertCircleIcon size={14} />
              <span>{playbackNotice}</span>
            </div>
          )}

          <div className={dockStyles.queueWrap}>
            <div className={dockStyles.queueHeader}>
              PROGRAMAÇÃO ({tracks.length})
            </div>
            <div className={dockStyles.queueList}>
              {tracks.map((track, idx) => {
                const isActive = idx === currentIndex;
                const srcType = detectTrackSourceType(track);
                return (
                  <button
                    key={track.id}
                    type="button"
                    className={`${dockStyles.queueItem} ${
                      isActive ? dockStyles.queueItemActive : ''
                    }`}
                    onClick={() => selectTrack(idx)}
                  >
                    <span className={dockStyles.queueIndex}>
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className={dockStyles.queueText}>
                      <span className={dockStyles.queueItemTitle}>{track.title}</span>
                      {track.artist && (
                        <span className={dockStyles.queueItemArtist}>{track.artist}</span>
                      )}
                    </div>
                    <span className={dockStyles.queueBadge}>
                      {srcType === 'youtube'
                        ? 'YT'
                        : srcType === 'spotify'
                          ? 'SPOTIFY'
                          : 'MP3'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      )}
    </RadioContext.Provider>
  );
}
