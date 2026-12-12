import type { DownloadResult, DownloadFormat } from '../types';

const TIMEOUT_MS = 280_000;

function getYoutubeId(input: string): string | null {
  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    let id: string | null = null;

    if (host === 'youtu.be') {
      id = url.pathname.split('/').filter(Boolean)[0] ?? null;
    } else if (['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
      id = url.searchParams.get('v');
      if (!id) id = url.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/)?.[1] ?? null;
    }

    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export async function downloadYouTubeContent(
  url: string,
  format: DownloadFormat
): Promise<DownloadResult> {
  const videoId = getYoutubeId(url.trim());
  if (!videoId) {
    throw new Error('URL inválida. Ingresa un enlace válido de YouTube.');
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch('/api/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${videoId}`, format }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const json = await response.json().catch(() => null);
      throw new Error(json?.error || 'No se pudo procesar la descarga.');
    }
    const blob = await response.blob();
    if (!blob.size) {
      throw new Error('El servidor no devolvió un archivo para descargar.');
    }

    let title = `youtube-${videoId}`;
    try {
      title = decodeURIComponent(response.headers.get('X-Download-Title') || title);
    } catch {
      title = `youtube-${videoId}`;
    }

    return {
      title,
      filename: response.headers.get('X-Download-Filename') || undefined,
      dl_url: URL.createObjectURL(blob),
      format,
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.name === 'AbortError') {
        throw new Error('La solicitud tardó demasiado. Intenta nuevamente.');
      }
      if (err.message === 'Failed to fetch') {
        throw new Error('No se pudo conectar con el servidor de descargas.');
      }
      throw err;
    }
    throw new Error('Error inesperado al procesar la solicitud.');
  } finally {
    window.clearTimeout(timeoutId);
  }
}
