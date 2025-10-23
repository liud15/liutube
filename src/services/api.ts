import type { Mp3ApiResponse, Mp4ApiResponse, DownloadResult, DownloadFormat } from '../types';

const API_KEY = 'liu_ofc';
const API_BASE_URL_MP3 = 'https://api.sylphy.xyz/download/ytmp3v2';
const API_BASE_URL_MP4 = 'https://api.sylphy.xyz/download/ytmp4';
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

export async function downloadYouTubeContent(
  url: string,
  format: DownloadFormat
): Promise<DownloadResult> {
  const normalizedUrl = normalizeUrl(url);

  if (!isValidUrl(normalizedUrl)) {
    throw new Error('URL inválida. Por favor, ingresa una URL válida de YouTube.');
  }

  if (format === 'mp3') {
    return downloadAudio(normalizedUrl);
  } else {
    return downloadVideo(normalizedUrl);
  }
}

async function downloadAudio(url: string): Promise<DownloadResult> {
  const normalizedUrl = normalizeUrl(url);

  if (!isValidUrl(normalizedUrl)) {
    throw new Error('URL inválida. Por favor, ingresa una URL válida de YouTube.');
  }

  const apiUrl = `${API_BASE_URL_MP3}?url=${encodeURIComponent(url)}&apikey=${encodeURIComponent(API_KEY)}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(apiUrl, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Error del servidor: ${response.status} ${response.statusText}`);
    }

    const json: Mp3ApiResponse = await response.json();

    if (!json || typeof json !== 'object') {
      throw new Error('Respuesta inválida del servidor');
    }

    if (!json.status || !json.data) {
      const errorMessage = json.message || 'La API devolvió un error';
      throw new Error(errorMessage);
    }

    if (!json.data.dl_url) {
      throw new Error('No se pudo obtener el enlace de descarga');
    }

    return {
      title: json.data.title || 'Audio descargado',
      dl_url: json.data.dl_url,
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
  const apiUrl = `${API_BASE_URL_MP4}?url=${encodeURIComponent(url)}&apikey=${encodeURIComponent(API_KEY)}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(apiUrl, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Error del servidor: ${response.status} ${response.statusText}`);
    }

    const json: Mp4ApiResponse = await response.json();

    if (!json || typeof json !== 'object') {
      throw new Error('Respuesta inválida del servidor');
    }

    if (!json.status || !json.res) {
      const errorMessage = json.message || 'La API devolvió un error';
      throw new Error(errorMessage);
    }

    if (!json.res.url) {
      throw new Error('No se pudo obtener el enlace de descarga');
    }

    return {
      title: json.res.title || 'Video descargado',
      dl_url: json.res.url,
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
