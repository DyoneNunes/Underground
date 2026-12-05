import { RadioSourceType, RadioTrack } from '@/types';

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
]);

const SPOTIFY_HOSTS = new Set(['open.spotify.com', 'play.spotify.com']);

const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YT_PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,}$/;
const SPOTIFY_URI_RE = /^spotify:(track|playlist|album|episode|show):([A-Za-z0-9]{22})$/;
const SPOTIFY_PATH_RE =
  /^\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|playlist|album|episode|show)\/([A-Za-z0-9]{22})(?:\/|$)/;

export interface ParsedYouTubeLink {
  videoId: string | null;
  playlistId: string | null;
  canonicalUrl: string;
}

export interface ParsedSpotifyLink {
  kind: 'track' | 'playlist' | 'album' | 'episode' | 'show';
  id: string;
  uri: string;
  canonicalUrl: string;
  embedUrl: string;
}

export function parseYouTubeUrl(rawUrl: string): ParsedYouTubeLink | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  let videoId: string | null = null;
  const rawList = parsed.searchParams.get('list');
  const playlistId = rawList && YT_PLAYLIST_ID_RE.test(rawList) ? rawList : null;

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    if (seg && YT_VIDEO_ID_RE.test(seg)) videoId = seg;
  } else {
    const pathParts = parsed.pathname.split('/').filter(Boolean);
    const vParam = parsed.searchParams.get('v');
    if (vParam && YT_VIDEO_ID_RE.test(vParam)) {
      videoId = vParam;
    } else if (
      pathParts.length >= 2 &&
      (pathParts[0] === 'embed' ||
        pathParts[0] === 'shorts' ||
        pathParts[0] === 'live') &&
      YT_VIDEO_ID_RE.test(pathParts[1])
    ) {
      videoId = pathParts[1];
    }
  }

  if (!videoId && !playlistId) return null;

  let canonicalUrl: string;
  if (videoId) {
    canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
    if (playlistId) canonicalUrl += `&list=${playlistId}`;
  } else {
    canonicalUrl = `https://www.youtube.com/playlist?list=${playlistId}`;
  }

  return { videoId, playlistId, canonicalUrl };
}

export function parseSpotifyUrl(rawUrl: string): ParsedSpotifyLink | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const uriMatch = trimmed.match(SPOTIFY_URI_RE);
  if (uriMatch) {
    const kind = uriMatch[1] as ParsedSpotifyLink['kind'];
    const id = uriMatch[2];
    return {
      kind,
      id,
      uri: `spotify:${kind}:${id}`,
      canonicalUrl: `https://open.spotify.com/${kind}/${id}`,
      embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

  const host = parsed.hostname.toLowerCase();
  if (!SPOTIFY_HOSTS.has(host)) return null;

  const pathMatch = parsed.pathname.match(SPOTIFY_PATH_RE);
  if (!pathMatch) return null;

  const kind = pathMatch[1] as ParsedSpotifyLink['kind'];
  const id = pathMatch[2];

  return {
    kind,
    id,
    uri: `spotify:${kind}:${id}`,
    canonicalUrl: `https://open.spotify.com/${kind}/${id}`,
    embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
  };
}

export function detectTrackSourceType(track: RadioTrack | null): RadioSourceType {
  if (!track) return 'audio';
  if (
    track.sourceType === 'audio' ||
    track.sourceType === 'youtube' ||
    track.sourceType === 'spotify'
  ) {
    return track.sourceType;
  }
  if (parseYouTubeUrl(track.audioUrl)) return 'youtube';
  if (parseSpotifyUrl(track.audioUrl)) return 'spotify';
  return 'audio';
}

export function getSourceLabel(type: RadioSourceType): string {
  if (type === 'youtube') return 'YOUTUBE';
  if (type === 'spotify') return 'SPOTIFY';
  return 'MP3';
}
