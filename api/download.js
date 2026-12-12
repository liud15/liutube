import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  downloadByCnvCx,
  downloadByEtaCloud,
  downloadByInnerTubeDirect,
  downloadByYtDlV3,
  extractYoutubeId,
  validateMediaBuffer,
} from '../lib/yt-scrapers.js';

export const config = { maxDuration: 300 };

function sanitizeFileName(name) {
  return String(name || 'youtube')
    .normalize('NFKD')
    .replace(/[^\w\s.-]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 90)
    .toLowerCase() || 'youtube';
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function getYoutubeId(input) {
  try {
    const url = new URL(input);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (!['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)) {
      return null;
    }
    return extractYoutubeId(input);
  } catch {
    return null;
  }
}

async function downloadWithScrapers(url, format) {
  const mode = format === 'mp3' ? 'audio' : 'video';
  const attempts = [
    { name: 'EtaCloud', run: () => downloadByEtaCloud(url, mode) },
    { name: 'cnv.cx', run: () => downloadByCnvCx(url, mode, '720') },
    { name: 'yt-dl-v3', run: () => downloadByYtDlV3(url, mode, '720') },
    { name: 'InnerTube', run: () => downloadByInnerTubeDirect(url, mode, '720') },
  ];

  try {
    return await Promise.any(attempts.map(async ({ name, run }) => {
      const media = await run();
      if (!media?.buffer) throw new Error(`${name}: no devolvió un archivo`);
      validateMediaBuffer(media.buffer, mode);
      console.info(`[download] ${name} obtuvo ${media.buffer.length} bytes`);
      return media;
    }));
  } catch (error) {
    const reasons = error?.errors
      ?.map((reason, index) => `${attempts[index].name}: ${reason?.message || reason}`)
      .join(' | ');
    const failure = new Error(reasons || 'Todos los scrapers fallaron.');
    failure.scraperReasons = reasons;
    throw failure;
  }
}

async function streamBuffer(res, buffer) {
  async function* chunks() {
    const chunkSize = 64 * 1024;
    for (let offset = 0; offset < buffer.length; offset += chunkSize) {
      yield buffer.subarray(offset, offset + chunkSize);
    }
  }

  await pipeline(Readable.from(chunks()), res);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Método no permitido.' });
  }

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  } catch {
    return sendJson(res, 400, { error: 'El cuerpo de la solicitud debe ser JSON válido.' });
  }

  const videoId = typeof body?.url === 'string' ? getYoutubeId(body.url) : null;
  const format = body?.format;
  if (!videoId) return sendJson(res, 400, { error: 'Ingresa un enlace válido de YouTube.' });
  if (format !== 'mp3' && format !== 'mp4') {
    return sendJson(res, 400, { error: 'Formato no compatible. Elige MP3 o MP4.' });
  }

  let media;
  try {
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    media = await downloadWithScrapers(url, format);
    if (!media?.buffer || !Buffer.isBuffer(media.buffer)) {
      throw new Error('El scraper no devolvió un archivo multimedia.');
    }
  } catch (error) {
    console.error('[download] Scrapers fallaron:', error?.scraperReasons || error?.message || error);
    return sendJson(res, 502, {
      error: 'Los scrapers no pudieron descargar este video. Prueba con otro enlace.',
    });
  }

  const title = String(media.title || `youtube-${videoId}`).trim().slice(0, 160);
  const extension = /^\.(mp3|mp4|m4a|webm)$/i.test(media.ext || '')
    ? media.ext.toLowerCase()
    : format === 'mp3' ? '.mp3' : '.mp4';
  const filename = `${sanitizeFileName(title)}${extension}`;

  res.statusCode = 200;
  res.setHeader('Content-Type', media.mime || (format === 'mp3' ? 'audio/mpeg' : 'video/mp4'));
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Download-Title', encodeURIComponent(title));
  res.setHeader('X-Download-Filename', filename);

  try {
    await streamBuffer(res, media.buffer);
  } catch (error) {
    console.error('[download] Falló el envío del archivo:', error?.message || error);
    if (!res.destroyed) res.destroy(error);
  }
}
