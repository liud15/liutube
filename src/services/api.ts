import type { DownloadResult, DownloadFormat } from '../types';

const API_KEY = 'liu-ofc';
const VIDEO_API_BASE_URL = 'https://api.evogb.org/dl/youtubeplay';
const AUDIO_API_BASE_URL = 'https://api.evogb.org/dl/youtubeplay';
const TIMEOUT_MS = 30000;

function normalizeUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed.match(/^https?:\/\//i)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function buildApiUrl(url: string, format: DownloadFormat): string {
  const isVideo = format === 'mp4';
  const apiUrl = isVideo ? VIDEO_API_BASE_URL : AUDIO_API_BASE_URL;
  const quality = isVideo ? '1080' : 'auto';
  const type = isVideo ? 'video' : 'audio';

  return `${apiUrl}?query=${encodeURIComponent(url)}&type=${type}&quality=${quality}&key=${encodeURIComponent(API_KEY)}`;
}

export async function downloadYouTubeContent(
  url: string,
  format: DownloadFormat
): Promise<DownloadResult> {
  const normalizedUrl = normalizeUrl(url);

  if (!isValidUrl(normalizedUrl)) {
    throw new Error('URL inválida. Por favor, ingresa una URL válida de YouTube.');
  }

  return format === 'mp3' ? downloadAudio(normalizedUrl) : downloadVideo(normalizedUrl);
}

async function downloadAudio(url: string): Promise<DownloadResult> {
  const apiUrl = buildApiUrl(url, 'mp3');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(apiUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Error del servidor: ${response.status} ${response.statusText}`);
    }

    const json = await response.json();

    if (!json || typeof json !== 'object' || !('status' in json) || !json.status || !('data' in json) || !json.data) {
      throw new Error((json as { message?: string })?.message || 'La API devolvió un error');
    }

    const data = json.data as { title?: string; download?: { url?: string } };

    if (!data.download?.url) {
      throw new Error('No se pudo obtener el enlace de descarga');
    }

    return {
      title: data.title || 'Audio descargado',
      dl_url: data.download.url,
      format: 'mp3',
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.name === 'AbortError') {
        throw new Error('La solicitud tardó demasiado. Por favor, intenta nuevamente.');
      }
      if (err.message.includes('Failed to fetch')) {
        throw new Error('No se pudo conectar con el servidor. Verifica tu conexión.');
      }
      throw err;
    }
    throw new Error('Error inesperado al procesar la solicitud');
  } finally {
    clearTimeout(timeoutId);
  }
}

async function downloadVideo(url: string): Promise<DownloadResult> {
  const apiUrl = buildApiUrl(url, 'mp4');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(apiUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Error del servidor: ${response.status} ${response.statusText}`);
    }

    const json = await response.json();

    if (!json || typeof json !== 'object' || !('status' in json) || !json.status || !('data' in json) || !json.data) {
      throw new Error((json as { message?: string })?.message || 'La API devolvió un error');
    }

    const data = json.data as { title?: string; download?: { url?: string } };

    if (!data.download?.url) {
      throw new Error('No se pudo obtener el enlace de descarga');
    }

    return {
      title: data.title || 'Video descargado',
      dl_url: data.download.url,
      format: 'mp4',
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.name === 'AbortError') {
        throw new Error('La solicitud tardó demasiado. Por favor, intenta nuevamente.');
      }
      if (err.message.includes('Failed to fetch')) {
        throw new Error('No se pudo conectar con el servidor. Verifica tu conexión.');
      }
      throw err;
    }
    throw new Error('Error inesperado al procesar la solicitud');
  } finally {
    clearTimeout(timeoutId);
  }
}
