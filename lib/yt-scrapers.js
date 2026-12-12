/**
 * lib/yt-scrapers.js — Scrapers propios y conectores resilientes de YouTube para IKAI Bot
 *
 * Incluye:
 *  1. EtaCloud / y2mate.gs (scraper propio con extracción dinámica de clave)
 *  2. cnv.cx v2 / iframe.y2meta-uk.com (scraper propio con túnel autenticado)
 *  3. yt-dl-v3 (app.raylais.cc.cd con x-api-key en consulta y descarga)
 *  4. InnerTube Direct (ANDROID / IOS / ANDROID_VR sin depender de /iframe_api + mux ffmpeg)
 *  5. Búsqueda resiliente (InnerTube POST /search, /results con maxHeaderSize=128KB, mp3juice)
 *  6. Conversión segura de audio (ffmpeg-static) y validación de buffers
 */

import fs from 'node:fs'
import fsPromises from 'node:fs/promises'
import https from 'node:https'
import http from 'node:http'
import path from 'node:path'
import zlib from 'node:zlib'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import axios from 'axios'

const require = createRequire(import.meta.url)

export const SCRAPER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const MAX_HEADER_SIZE = 131072
const YT_ID_REGEX =
  /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtube\.com\/watch\?.*?[?&]v=)([a-zA-Z0-9_-]{11})/

export const YT_DL_V3_API = process.env.YT_DL_V3_API || 'https://app.raylais.cc.cd/api/dl/yt'
export const YT_DL_V3_KEY = process.env.YT_DL_V3_KEY || 'antugyk18jxmm'

// ─── Utilidades compartidas ───────────────────────────────────────────────────

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function extractYoutubeId(value) {
  const clean = String(value || '').trim()
  const match = clean.match(YT_ID_REGEX)
  if (match?.[1]) return match[1]
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) return clean
  return null
}

export function toYoutubeUrl(value) {
  const id = extractYoutubeId(value)
  return id ? `https://www.youtube.com/watch?v=${id}` : value
}

export function isYoutubeUrl(text) {
  return /(?:youtube\.com|youtu\.be)/i.test(String(text))
}

export function normalizeVideoQuality(quality = '720') {
  const num = parseInt(String(quality || '').replace(/[^\d]/g, ''), 10)
  if (Number.isFinite(num) && num > 0) return String(num)
  return '720'
}

export function getFfmpegBin() {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH
  }
  try {
    const ffmpegStatic = require('ffmpeg-static')
    if (ffmpegStatic && fs.existsSync(ffmpegStatic)) return ffmpegStatic
  } catch {}
  const localCandidate = path.join(
    process.cwd(),
    'node_modules',
    'ffmpeg-static',
    process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  )
  try {
    if (fs.existsSync(localCandidate)) return localCandidate
  } catch {}
  return 'ffmpeg'
}

export function runFfmpegArgs(args, timeoutMs = 120_000) {
  const bin = getFfmpegBin()
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL') } catch {}
      reject(new Error(`ffmpeg agotó el tiempo (${Math.round(timeoutMs / 1000)}s)`))
    }, timeoutMs)
    if (timer.unref) timer.unref()

    child.stderr.on('data', (chunk) => {
      if (stderr.length < 4000) stderr += chunk.toString()
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) return resolve()
      reject(new Error(`ffmpeg código ${code}: ${stderr.slice(-300).trim()}`))
    })
  })
}

/**
 * Convierte cualquier audio/media local a MP3 u OGG Opus válido usando ffmpeg-static.
 */
export async function transcodeAudioFile(inputPath, outputPath, target = 'mp3') {
  const args =
    target === 'ogg'
      ? ['-y', '-i', inputPath, '-vn', '-c:a', 'libopus', '-b:a', '128k', '-vbr', 'on', '-compression_level', '10', '-f', 'ogg', outputPath]
      : ['-y', '-i', inputPath, '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3', outputPath]
  await runFfmpegArgs(args, 120_000)
  const st = await fsPromises.stat(outputPath).catch(() => null)
  if (!st || st.size < 1024) {
    throw new Error(`ffmpeg generó un archivo ${target} vacío o corrupto`)
  }
  return outputPath
}

/**
 * Si el archivo en disco no es .mp3, lo convierte a .mp3 en outputDir y elimina el original.
 */
export async function ensureMp3File(inputPath, outputDir, currentExt = '.mp3') {
  if (String(currentExt).toLowerCase() === '.mp3') return { path: inputPath, converted: false }
  await fsPromises.mkdir(outputDir, { recursive: true })
  const mp3Out = path.join(outputDir, `${Date.now()}_${randomUUID().slice(0, 8)}.mp3`)
  try {
    await transcodeAudioFile(inputPath, mp3Out, 'mp3')
    await fsPromises.unlink(inputPath).catch(() => {})
    return { path: mp3Out, converted: true }
  } catch {
    await fsPromises.unlink(mp3Out).catch(() => {})
    return { path: inputPath, converted: false }
  }
}

async function transcodeAudioBufferToMp3(buffer, ext = '.m4a') {
  const dir = path.join(tmpdir(), `ikai-aud-${Date.now()}-${randomUUID()}`)
  await fsPromises.mkdir(dir, { recursive: true })
  const safeExt = ext.startsWith('.') ? ext : `.${ext}`
  const inFile = path.join(dir, `in${safeExt}`)
  const outFile = path.join(dir, 'out.mp3')
  try {
    await fsPromises.writeFile(inFile, buffer)
    await transcodeAudioFile(inFile, outFile, 'mp3')
    return await fsPromises.readFile(outFile)
  } finally {
    await fsPromises.rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

async function muxVideoAudioBuffers(videoBuffer, audioBuffer) {
  const dir = path.join(tmpdir(), `ikai-mux-${Date.now()}-${randomUUID()}`)
  await fsPromises.mkdir(dir, { recursive: true })
  const vFile = path.join(dir, 'v.mp4')
  const aFile = path.join(dir, 'a.m4a')
  const outFile = path.join(dir, 'out.mp4')
  try {
    await Promise.all([
      fsPromises.writeFile(vFile, videoBuffer),
      fsPromises.writeFile(aFile, audioBuffer),
    ])
    await runFfmpegArgs(
      ['-y', '-i', vFile, '-i', aFile, '-c:v', 'copy', '-c:a', 'copy', '-movflags', '+faststart', outFile],
      120_000
    )
    const out = await fsPromises.readFile(outFile)
    if (out.length < 25_000) throw new Error('ffmpeg mux generó MP4 vacío')
    return out
  } finally {
    await fsPromises.rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

export function validateMediaBuffer(buf, mode = 'video') {
  if (!buf || !Buffer.isBuffer(buf) || buf.length === 0) {
    throw new Error('Buffer vacío o inválido')
  }

  const headPreview = buf.subarray(0, 512).toString('utf8').trimStart().toLowerCase()
  if (
    headPreview.startsWith('<!doctype') ||
    headPreview.startsWith('<html') ||
    headPreview.startsWith('<head') ||
    headPreview.startsWith('<?xml') ||
    headPreview.startsWith('{"error"') ||
    headPreview.startsWith('{"status":false') ||
    headPreview.startsWith('{"success":false')
  ) {
    throw new Error('El proveedor devolvió una página de error HTML/XML/JSON en lugar del archivo multimedia')
  }

  if (mode === 'video') {
    if (buf.length < 25_000) {
      throw new Error('Archivo de video sospechosamente pequeño (<25KB)')
    }
    const magic = buf.subarray(0, 64).toString('hex')
    const ascii = buf.subarray(0, 64).toString('ascii')
    if (magic.startsWith('1a45dfa3')) {
      throw new Error('El proveedor devolvió formato WebM/MKV incompatible con el reproductor de WhatsApp')
    }
    if (!magic.includes('66747970') && !ascii.includes('ftyp')) {
      throw new Error('El archivo no contiene un encabezado MP4 válido (ftyp)')
    }
  } else if (buf.length < 4096) {
    throw new Error('Archivo de audio sospechosamente pequeño (<4KB)')
  }

  return true
}

export async function validateMediaFile(filePath, mode = 'video') {
  const st = await fsPromises.stat(filePath).catch(() => null)
  const size = st?.size || 0
  if (!size || (mode === 'video' ? size < 25_000 : size < 4096)) {
    throw new Error('El archivo descargado está vacío o es demasiado pequeño')
  }
  const fh = await fsPromises.open(filePath, 'r')
  try {
    const head = Buffer.alloc(Math.min(512, size))
    await fh.read(head, 0, head.length, 0)
    const preview = head.toString('utf8').trimStart().toLowerCase()
    if (
      preview.startsWith('<!doctype') ||
      preview.startsWith('<html') ||
      preview.startsWith('<head') ||
      preview.startsWith('<?xml') ||
      preview.startsWith('{"error"') ||
      preview.startsWith('{"status":false') ||
      preview.startsWith('{"success":false')
    ) {
      throw new Error('El archivo descargado contiene una página de error HTML/XML/JSON')
    }
    if (mode === 'video') {
      const magic = head.subarray(0, 64).toString('hex')
      const ascii = head.subarray(0, 64).toString('ascii')
      if (magic.startsWith('1a45dfa3')) {
        throw new Error('Formato WebM/MKV incompatible con WhatsApp')
      }
      if (!magic.includes('66747970') && !ascii.includes('ftyp')) {
        throw new Error('Encabezado MP4 inválido (sin ftyp)')
      }
    }
  } finally {
    await fh.close().catch(() => {})
  }
  return size
}

/**
 * Petición HTTPS/HTTP GET tolerante a cabeceras grandes (>16KB de YouTube) con redirecciones.
 */
export function httpGetBigHeaders(url, headers = {}, timeoutMs = 15_000, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    let settled = false
    const done = (fn, val) => {
      if (settled) return
      settled = true
      fn(val)
    }

    let parsed
    try {
      parsed = new URL(url)
    } catch (e) {
      return done(reject, e)
    }

    const client = parsed.protocol === 'http:' ? http : https
    const req = client.request(
      parsed,
      {
        method: 'GET',
        maxHeaderSize: MAX_HEADER_SIZE,
        headers: {
          'User-Agent': SCRAPER_UA,
          'Accept-Encoding': 'gzip, deflate, br',
          ...headers,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode || 0
        if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume()
          const nextUrl = new URL(res.headers.location, parsed).toString()
          return httpGetBigHeaders(nextUrl, headers, timeoutMs, redirectsLeft - 1)
            .then((v) => done(resolve, v))
            .catch((e) => done(reject, e))
        }

        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          let raw = Buffer.concat(chunks)
          const enc = String(res.headers['content-encoding'] || '').toLowerCase()
          try {
            if (enc.includes('br')) raw = zlib.brotliDecompressSync(raw)
            else if (enc.includes('gzip')) raw = zlib.gunzipSync(raw)
            else if (enc.includes('deflate')) raw = zlib.inflateSync(raw)
          } catch {}
          done(resolve, {
            ok: status >= 200 && status < 300,
            status,
            headers: res.headers,
            url: parsed.toString(),
            buffer: raw,
            text: () => raw.toString('utf8'),
          })
        })
        res.on('error', (e) => done(reject, e))
      }
    )

    req.on('timeout', () => {
      req.destroy(new Error(`Timeout GET después de ${timeoutMs}ms`))
    })
    req.on('error', (e) => done(reject, e))
    req.end()
  })
}

export async function fetchBufferWithHeaders(
  url,
  { headers = {}, timeoutMs = 120_000, maxBytes = 125 * 1024 * 1024 } = {}
) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  if (timer.unref) timer.unref()

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': SCRAPER_UA, Accept: '*/*', ...headers },
      redirect: 'follow',
    })
    if (!res.ok) {
      const httpErr = new Error(`HTTP ${res.status}`)
      httpErr.noRetry = res.status >= 400
      throw httpErr
    }

    const ct = String(res.headers.get('content-type') || '').toLowerCase()
    if (ct.includes('text/html') || ct.includes('application/xml') || ct.includes('text/xml')) {
      res.body?.cancel?.().catch(() => {})
      const ctErr = new Error(`El servidor devolvió ${ct} en lugar de media`)
      ctErr.noRetry = true
      throw ctErr
    }

    const cl = parseInt(res.headers.get('content-length') || '0', 10)
    if (cl > 0 && cl > maxBytes) {
      res.body?.cancel?.().catch(() => {})
      const szErr = new Error(`Archivo excede el máximo de ${Math.round(maxBytes / (1024 * 1024))} MB`)
      szErr.noRetry = true
      throw szErr
    }

    const reader = res.body.getReader()
    const chunks = []
    let totalBytes = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        reader.cancel('Excede tamaño máximo').catch(() => {})
        throw new Error(`Descarga superó ${Math.round(maxBytes / (1024 * 1024))} MB`)
      }
      chunks.push(value)
    }
    const buf = Buffer.concat(chunks, totalBytes)
    if (buf.length < 1500) throw new Error('Buffer descargado demasiado pequeño')
    return buf
  } catch (err) {
    if (err?.name === 'AbortError' || err?.code === 'ABORT_ERR') {
      throw new Error(`Descarga agotó el tiempo de espera (${Math.round(timeoutMs / 1000)}s)`)
    }
    if (err?.noRetry) throw err
    try {
      const res = await axios.get(url, {
        responseType: 'arraybuffer',
        maxRedirects: 8,
        maxContentLength: maxBytes,
        timeout: timeoutMs,
        headers: { 'User-Agent': SCRAPER_UA, Accept: '*/*', ...headers },
        validateStatus: (s) => s >= 200 && s < 400,
      })
      const ct = String(res.headers?.['content-type'] || '').toLowerCase()
      if (ct.includes('text/html') || ct.includes('application/xml') || ct.includes('text/xml')) {
        throw new Error(`El servidor devolvió ${ct}`)
      }
      const buf = Buffer.isBuffer(res.data) ? res.data : Buffer.from(res.data)
      if (buf.length < 1500) throw new Error('Buffer descargado demasiado pequeño')
      return buf
    } catch {
      throw err
    }
  } finally {
    clearTimeout(timer)
  }
}

// ─── Scraper Propio 1: EtaCloud / y2mate.gs (y2mate.nu) ───────────────────────

const ETACLOUD_API = 'https://eta.etacloud.org'
let _etaKeyCache = { apiKey: null, origin: 'https://y2mate.gs', expiresAt: 0 }

async function getEtaCloudAuth(forceRefresh = false) {
  const now = Date.now()
  if (forceRefresh || !_etaKeyCache.apiKey || now >= _etaKeyCache.expiresAt) {
    const home = await axios.get('https://y2mate.nu/', {
      headers: { 'User-Agent': SCRAPER_UA },
      timeout: 12_000,
    })
    const origin = (() => {
      try { return new URL(home.request?.res?.responseUrl || 'https://y2mate.gs/').origin } catch { return 'https://y2mate.gs' }
    })()
    const encMatch = String(home.data || '').match(/decodeKey\(['"]([^'"]+)['"]\)/)
    if (!encMatch?.[1]) throw new Error('EtaCloud: no se pudo extraer decodeKey del frontend')
    const apiKey = Buffer.from(encMatch[1].split('').reverse().join(''), 'base64').toString('utf8').trim()
    if (!apiKey) throw new Error('EtaCloud: clave decodificada vacía')
    _etaKeyCache = { apiKey, origin, expiresAt: now + 600_000 }
  }

  const hdrs = { 'User-Agent': SCRAPER_UA, Origin: _etaKeyCache.origin, Referer: `${_etaKeyCache.origin}/` }
  const auth = await axios.get(
    `${ETACLOUD_API}/api/v1/auth?api_key=${encodeURIComponent(_etaKeyCache.apiKey)}&_=${Date.now()}`,
    { headers: hdrs, timeout: 12_000 }
  )
  if ((auth.data?.error > 0 || !auth.data?.key) && !forceRefresh) {
    return getEtaCloudAuth(true)
  }
  if (auth.data?.error > 0 || !auth.data?.key) {
    throw new Error(`EtaCloud auth error: ${JSON.stringify(auth.data)}`)
  }
  return {
    tokenKey: auth.data.key,
    geo: auth.data.geo,
    origin: _etaKeyCache.origin,
    host: new URL(_etaKeyCache.origin).hostname,
    hdrs,
  }
}

export async function downloadByEtaCloud(videoUrl, mode = 'audio') {
  const vid = extractYoutubeId(videoUrl)
  if (!vid) throw new Error('EtaCloud: URL de YouTube inválida')
  const format = mode === 'audio' ? 'mp3' : 'mp4'
  const { tokenKey, host, hdrs } = await getEtaCloudAuth(false)

  const init = await axios.get(`${ETACLOUD_API}/api/v1/init?_=${Date.now()}`, {
    headers: { ...hdrs, Authorization: `Bearer ${tokenKey}` },
    timeout: 12_000,
  })
  if (init.data?.error > 0 || !init.data?.convertURL) {
    throw new Error(`EtaCloud init error: ${JSON.stringify(init.data)}`)
  }

  let convertUrl = init.data.convertURL
  let convData = null
  for (let hop = 0; hop < 3; hop++) {
    if (convertUrl.includes('&v=')) convertUrl = convertUrl.split('&v=')[0]
    const convRes = await axios.get(`${convertUrl}&v=${vid}&f=${format}&_=${Date.now()}`, {
      headers: hdrs,
      timeout: 30_000,
    })
    convData = convRes.data
    if (convData?.error > 0) throw new Error(`EtaCloud convert error ${convData.error}`)
    if (convData?.redirect === 1 && convData?.redirectURL) {
      convertUrl = convData.redirectURL
      continue
    }
    break
  }

  let title = convData?.title || ''
  if (convData?.progressURL && convData?.progress !== 3 && !convData?.geo && convData?.status !== 'download') {
    for (let i = 0; i < 16; i++) {
      await sleep(2000)
      const progRes = await axios.get(`${convData.progressURL}&_=${Date.now()}`, {
        headers: hdrs,
        timeout: 15_000,
      })
      if (progRes.data?.error > 0) throw new Error(`EtaCloud progress error ${progRes.data.error}`)
      if (progRes.data?.title) title = progRes.data.title
      if (progRes.data?.progress >= 3 || progRes.data?.status === 'download') break
    }
  }

  const baseDl = convData?.downloadURL
  if (!baseDl) throw new Error('EtaCloud: no se recibió URL de descarga')

  const candidates = [`${baseDl}&v=${vid}&f=${format}&r=${host}`, baseDl]
  let lastErr = null
  for (const dl of candidates) {
    try {
      const buf = await fetchBufferWithHeaders(dl, { headers: hdrs, timeoutMs: 120_000 })
      validateMediaBuffer(buf, mode)
      return {
        buffer: buf,
        mime: mode === 'audio' ? 'audio/mpeg' : 'video/mp4',
        ext: mode === 'audio' ? '.mp3' : '.mp4',
        source: 'y2mate.gs/etacloud',
        title,
      }
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr || new Error('EtaCloud: falló la descarga del enlace final')
}

// ─── Scraper Propio 2: cnv.cx v2 (iframe.y2meta-uk.com) ───────────────────────

const CNV_BASE = 'https://cnv.cx'
const CNV_ORIGIN = 'https://iframe.y2meta-uk.com'
const CNV_HEADERS = {
  Origin: CNV_ORIGIN,
  Referer: `${CNV_ORIGIN}/`,
  'User-Agent': SCRAPER_UA,
}

async function fetchCnvKey(videoUrl) {
  const res = await axios.get(`${CNV_BASE}/v2/sanity/key?link=${encodeURIComponent(videoUrl)}`, {
    headers: { ...CNV_HEADERS, Accept: 'application/json, */*' },
    timeout: 12_000,
  })
  if (!res.data?.key) throw new Error('cnv.cx: key inválida')
  return String(res.data.key)
}

export async function downloadByCnvCx(videoUrl, mode = 'audio', quality = '720') {
  const cleanUrl = toYoutubeUrl(videoUrl)
  if (!extractYoutubeId(cleanUrl)) throw new Error('cnv.cx: URL de YouTube inválida')

  const reqQ = normalizeVideoQuality(quality)
  const videoQualities =
    mode === 'audio'
      ? ['480']
      : [...new Set([reqQ === '1080' ? '1080' : reqQ === '360' ? '360' : reqQ === '480' ? '480' : '720', '480', '360'])]

  let key = await fetchCnvKey(cleanUrl)
  let lastErr = null
  const deadlineAt = Date.now() + 65_000

  for (const vq of videoQualities) {
    const remainingMs = deadlineAt - Date.now()
    if (remainingMs < 5_000) break
    try {
      const type = mode === 'audio' ? 'mp3' : 'mp4'
      const payload = new URLSearchParams({
        link: cleanUrl,
        format: type,
        audioBitrate: '128',
        videoQuality: vq,
        filenameStyle: 'pretty',
        vCodec: 'h264',
      }).toString()

      const conv = await axios.post(`${CNV_BASE}/v2/converter`, payload, {
        headers: {
          ...CNV_HEADERS,
          key,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: '*/*',
        },
        timeout: Math.min(25_000, remainingMs),
        validateStatus: () => true,
      })

      if (conv.status === 401 || conv.status === 403 || conv.status === 400) {
        key = await fetchCnvKey(cleanUrl)
        throw new Error(`cnv.cx converter HTTP ${conv.status}`)
      }
      if (conv.status >= 400 || !conv.data?.url) {
        throw new Error(conv.data?.message || conv.data?.error || `cnv.cx HTTP ${conv.status}`)
      }

      const dlRemainingMs = deadlineAt - Date.now()
      if (dlRemainingMs < 4_000) throw new Error('cnv.cx: tiempo agotado antes de descargar')
      const buf = await fetchBufferWithHeaders(conv.data.url, {
        headers: CNV_HEADERS,
        timeoutMs: Math.min(45_000, dlRemainingMs),
      })
      validateMediaBuffer(buf, mode)
      return {
        buffer: buf,
        mime: mode === 'audio' ? 'audio/mpeg' : 'video/mp4',
        ext: mode === 'audio' ? '.mp3' : '.mp4',
        source: 'cnv.cx',
        quality: mode === 'video' ? `${vq}p` : '128kbps',
      }
    } catch (err) {
      lastErr = err
    }
  }

  throw lastErr || new Error('cnv.cx falló')
}

// ─── Scraper 3: yt-dl-v3 (app.raylais.cc.cd con x-api-key en descarga) ────────

export function getYtDlV3Headers() {
  return {
    'x-api-key': YT_DL_V3_KEY,
    'User-Agent': SCRAPER_UA,
  }
}

export function mapQualityToYtDlV3Mode(quality = '720', explicitMode = null) {
  if (explicitMode && ['fast', 'medium', 'best'].includes(explicitMode)) return explicitMode
  const q = parseInt(normalizeVideoQuality(quality), 10)
  if (q >= 1080) return 'best'
  if (q <= 360) return 'fast'
  return 'medium'
}

export async function requestYtDlV3(
  videoUrl,
  { format = 'mp4', mode = 'medium', timeout = 90_000 } = {}
) {
  const cleanUrl = toYoutubeUrl(videoUrl)
  const apiUrl = new URL(YT_DL_V3_API)
  apiUrl.searchParams.set('url', cleanUrl)
  apiUrl.searchParams.set('format', format)
  apiUrl.searchParams.set('mode', mode)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  if (timer.unref) timer.unref()

  let resData
  try {
    const res = await fetch(apiUrl.toString(), {
      method: 'GET',
      headers: getYtDlV3Headers(),
      signal: controller.signal,
    })
    const rawText = await res.text()
    try {
      resData = JSON.parse(rawText)
    } catch {
      throw new Error(`yt-dl-v3 respuesta inválida (HTTP ${res.status}): ${rawText.slice(0, 120)}`)
    }
    if (!res.ok || !resData?.success) {
      const err = resData?.error || {}
      const code = err.code || `HTTP_${res.status}`
      const apiErr = new Error(`[yt-dl-v3 ${code}] ${err.message || `HTTP ${res.status}`}`)
      apiErr.code = code
      apiErr.status = res.status
      throw apiErr
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error(`[yt-dl-v3] Timeout después de ${Math.round(timeout / 1000)}s`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }

  if (!resData?.url) throw new Error('[yt-dl-v3] La API no devolvió URL de descarga')
  return resData
}

export async function downloadByYtDlV3(videoUrl, mode = 'audio', quality = '720') {
  const format = mode === 'audio' ? 'mp3' : 'mp4'
  const apiMode = mode === 'audio' ? 'medium' : mapQualityToYtDlV3Mode(quality)
  const resData = await requestYtDlV3(videoUrl, { format, mode: apiMode, timeout: 60_000 })

  const buf = await fetchBufferWithHeaders(resData.url, {
    headers: getYtDlV3Headers(),
    timeoutMs: 120_000,
  })
  validateMediaBuffer(buf, mode)

  return {
    buffer: buf,
    mime: mode === 'audio' ? 'audio/mpeg' : 'video/mp4',
    ext: mode === 'audio' ? '.mp3' : '.mp4',
    source: 'yt-dl-v3',
    quality: resData.quality || (mode === 'audio' ? '192kbps' : `${normalizeVideoQuality(quality)}p`),
  }
}

// ─── Scraper Propio 4: InnerTube Direct Multi-Client (/youtubei/v1/player) ────

const INNERTUBE_CLIENTS = [
  {
    name: 'ANDROID',
    clientId: '3',
    ua: 'com.google.android.youtube/20.10.38 (Linux; U; Android 15) gzip',
    ctx: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 35, osName: 'Android', osVersion: '15', hl: 'es', gl: 'PE' },
  },
  {
    name: 'IOS',
    clientId: '5',
    ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_1 like Mac OS X; es_PE)',
    ctx: { clientName: 'IOS', clientVersion: '20.10.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.1.22D72', hl: 'es', gl: 'PE' },
  },
  {
    name: 'ANDROID_VR',
    clientId: '28',
    ua: 'com.google.android.apps.youtube.vr.oculus/1.62.27 (Linux; U; Android 12L; Quest 3) gzip',
    ctx: { clientName: 'ANDROID_VR', clientVersion: '1.62.27', androidSdkVersion: 32, osName: 'Android', osVersion: '12L', deviceMake: 'Oculus', deviceModel: 'Quest 3', hl: 'es', gl: 'PE' },
  },
]

async function fetchInnerTubeClientStreams(client, videoId) {
  const res = await axios.post(
    'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
    {
      videoId,
      context: { client: client.ctx },
      contentCheckOk: true,
      racyCheckOk: true,
    },
    {
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': client.ua,
        'X-YouTube-Client-Name': client.clientId,
        'X-YouTube-Client-Version': client.ctx.clientVersion,
      },
      timeout: 10_000,
      validateStatus: () => true,
    }
  )
  if (res.status !== 200 || !res.data) {
    throw new Error(`InnerTube ${client.name} HTTP ${res.status}`)
  }
  const ps = res.data.playabilityStatus
  if (ps?.status && ps.status !== 'OK') {
    throw new Error(`InnerTube ${client.name}: ${ps.status}${ps.reason ? ` (${ps.reason})` : ''}`)
  }
  const sd = res.data.streamingData || {}
  const muxed = (sd.formats || []).filter((f) => f?.url)
  const adaptive = (sd.adaptiveFormats || []).filter((f) => f?.url)
  if (!muxed.length && !adaptive.length) {
    throw new Error(`InnerTube ${client.name}: sin URLs directas`)
  }
  return { muxed, adaptive, details: res.data.videoDetails || {} }
}

async function downloadFromInnerTubeClient(client, videoId, mode, quality) {
  const { muxed, adaptive, details } = await fetchInnerTubeClientStreams(client, videoId)
  const clientHeaders = { 'User-Agent': client.ua }

  if (mode === 'audio') {
    const audioPick =
      adaptive
        .filter((f) => /^audio\/mp4/i.test(String(f.mimeType || '')))
        .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0))[0] ||
      adaptive
        .filter((f) => /^audio\//i.test(String(f.mimeType || '')))
        .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0))[0]

    if (audioPick?.url) {
      try {
        const rawBuf = await fetchBufferWithHeaders(audioPick.url, { headers: clientHeaders, timeoutMs: 60_000 })
        const rawExt = /webm|opus/i.test(String(audioPick.mimeType || '')) ? '.webm' : '.m4a'
        try {
          const mp3Buf = await transcodeAudioBufferToMp3(rawBuf, rawExt)
          validateMediaBuffer(mp3Buf, 'audio')
          return { buffer: mp3Buf, mime: 'audio/mpeg', ext: '.mp3', source: `innertube-${client.name.toLowerCase()}`, title: details.title }
        } catch {
          validateMediaBuffer(rawBuf, 'audio')
          return { buffer: rawBuf, mime: rawExt === '.m4a' ? 'audio/mp4' : 'audio/webm', ext: rawExt, source: `innertube-${client.name.toLowerCase()}`, title: details.title }
        }
      } catch {
        // Si adaptive audio requiere PO Token (403), intentar extraer MP3 de MP4 progresivo (itag 18)
      }
    }

    const muxAudioSource = muxed.find((f) => /video\/mp4/i.test(String(f.mimeType || '')) && (!f.contentLength || Number(f.contentLength) <= 65 * 1024 * 1024))
    if (!muxAudioSource?.url) throw new Error(`InnerTube ${client.name}: sin stream de audio válido`)
    const muxBuf = await fetchBufferWithHeaders(muxAudioSource.url, { headers: clientHeaders, timeoutMs: 90_000, maxBytes: 70 * 1024 * 1024 })
    const mp3Buf = await transcodeAudioBufferToMp3(muxBuf, '.mp4')
    validateMediaBuffer(mp3Buf, 'audio')
    return { buffer: mp3Buf, mime: 'audio/mpeg', ext: '.mp3', source: `innertube-${client.name.toLowerCase()}`, title: details.title }
  }

  const targetH = parseInt(normalizeVideoQuality(quality), 10) || 720
  const maxStreamBytes = 90 * 1024 * 1024

  if (targetH >= 480) {
    const audioPick = adaptive
      .filter((f) => /^audio\/mp4/i.test(String(f.mimeType || '')) && Number(f.contentLength || 0) < 40 * 1024 * 1024)
      .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0))[0]
    const videoPick = adaptive
      .filter((f) => {
        const mime = String(f.mimeType || '')
        const h = Number(f.height || 0)
        const cl = Number(f.contentLength || 0)
        return /video\/mp4/i.test(mime) && /avc1/i.test(mime) && h > 0 && h <= targetH && (!cl || cl < maxStreamBytes)
      })
      .sort((a, b) => Number(b.height || 0) - Number(a.height || 0) || Number(b.bitrate || 0) - Number(a.bitrate || 0))[0]

    if (videoPick?.url && audioPick?.url && Number(videoPick.height || 0) >= 480) {
      try {
        const [vBuf, aBuf] = await Promise.all([
          fetchBufferWithHeaders(videoPick.url, { headers: clientHeaders, timeoutMs: 90_000, maxBytes: maxStreamBytes }),
          fetchBufferWithHeaders(audioPick.url, { headers: clientHeaders, timeoutMs: 60_000, maxBytes: 45 * 1024 * 1024 }),
        ])
        const muxedBuf = await muxVideoAudioBuffers(vBuf, aBuf)
        validateMediaBuffer(muxedBuf, 'video')
        return { buffer: muxedBuf, mime: 'video/mp4', ext: '.mp4', source: `innertube-${client.name.toLowerCase()}`, title: details.title, quality: `${videoPick.height}p` }
      } catch {}
    }
  }

  const progPick = muxed
    .filter((f) => /video\/mp4/i.test(String(f.mimeType || '')))
    .sort((a, b) => {
      const ah = Number(a.height || 0), bh = Number(b.height || 0)
      const aScore = ah <= targetH ? ah + 10000 : 10000 - ah
      const bScore = bh <= targetH ? bh + 10000 : 10000 - bh
      return bScore - aScore
    })[0]
  if (!progPick?.url) throw new Error(`InnerTube ${client.name}: sin formato MP4 progresivo`)

  const buf = await fetchBufferWithHeaders(progPick.url, { headers: clientHeaders, timeoutMs: 120_000 })
  validateMediaBuffer(buf, 'video')
  return {
    buffer: buf,
    mime: 'video/mp4',
    ext: '.mp4',
    source: `innertube-${client.name.toLowerCase()}`,
    title: details.title,
    quality: progPick.height ? `${progPick.height}p` : '360p',
  }
}

export async function downloadByInnerTubeDirect(videoUrl, mode = 'audio', quality = '720') {
  const vid = extractYoutubeId(videoUrl)
  if (!vid) throw new Error('InnerTube: URL de YouTube inválida')

  let lastErr = null
  for (const client of INNERTUBE_CLIENTS) {
    try {
      return await downloadFromInnerTubeClient(client, vid, mode, quality)
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr || new Error('InnerTube falló en todos los clientes')
}

// ─── Búsqueda propia resiliente (sin depender de EVOGB/OrbitX) ────────────────

function cleanTitle(value) {
  return String(value || '')
    .replace(/\\u0026/g, '&')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

function textFromRuns(value) {
  if (!value) return ''
  if (typeof value.simpleText === 'string') return value.simpleText
  if (Array.isArray(value.runs)) return value.runs.map((r) => r?.text || '').join('')
  return ''
}

function walkNode(node, callback) {
  if (!node || typeof node !== 'object') return
  callback(node)
  if (Array.isArray(node)) {
    for (const x of node) walkNode(x, callback)
    return
  }
  for (const v of Object.values(node)) walkNode(v, callback)
}

function mapVideoRenderer(renderer) {
  const id = renderer?.videoId
  if (!id) return null
  const title = cleanTitle(textFromRuns(renderer.title))
  if (!title) return null
  const author =
    textFromRuns(renderer.ownerText) ||
    textFromRuns(renderer.longBylineText) ||
    textFromRuns(renderer.shortBylineText) ||
    'Desconocido'
  const duration =
    renderer.lengthText?.simpleText ||
    renderer.thumbnailOverlays?.find((o) => o?.thumbnailOverlayTimeStatusRenderer)
      ?.thumbnailOverlayTimeStatusRenderer?.text?.simpleText ||
    'N/A'
  const viewRaw = renderer.viewCountText?.simpleText || textFromRuns(renderer.shortViewCountText) || ''
  const views = Number(viewRaw.replace(/[^\d]/g, '') || 0)
  const ago = textFromRuns(renderer.publishedTimeText) || 'N/A'
  const thumbs = renderer.thumbnail?.thumbnails || []
  const thumbnail = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
  return {
    id,
    title,
    url: `https://youtu.be/${id}`,
    thumbnail,
    duration,
    views,
    ago,
    author: cleanTitle(author),
  }
}

export async function searchInnerTube(query, limit = 10) {
  const text = String(query || '').trim()
  if (!text) throw new Error('Búsqueda vacía')

  const res = await axios.post(
    'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
    {
      context: {
        client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'es', gl: 'PE' },
      },
      query: text,
    },
    {
      headers: {
        'User-Agent': SCRAPER_UA,
        'Content-Type': 'application/json',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
      },
      timeout: 12_000,
    }
  )

  const videos = []
  walkNode(res.data, (node) => {
    if (videos.length >= limit) return
    if (node?.videoRenderer) {
      const info = mapVideoRenderer(node.videoRenderer)
      if (info && !videos.some((v) => v.id === info.id)) videos.push(info)
    }
  })

  if (!videos.length) throw new Error('InnerTube search: sin resultados')
  return videos
}

export async function searchMp3Juice(query, limit = 10) {
  const text = String(query || '').trim()
  if (!text) throw new Error('Búsqueda vacía')
  const res = await axios.get(`https://wwd.mp3juice.blog/search.php?q=${encodeURIComponent(text)}`, {
    headers: { 'User-Agent': SCRAPER_UA, Accept: 'application/json' },
    timeout: 10_000,
  })
  const items = Array.isArray(res.data?.items) ? res.data.items : []
  const videos = items
    .filter((v) => v?.id && /^[a-zA-Z0-9_-]{11}$/.test(String(v.id)))
    .slice(0, limit)
    .map((v) => ({
      id: v.id,
      title: cleanTitle(v.title || `YouTube ${v.id}`),
      url: `https://youtu.be/${v.id}`,
      thumbnail: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
      duration: v.duration || 'N/A',
      views: 0,
      ago: 'N/A',
      author: cleanTitle(v.channelTitle || 'Desconocido'),
    }))
  if (!videos.length) throw new Error('mp3juice search: sin resultados')
  return videos
}
