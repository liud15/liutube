const EVOGB_BASE = 'https://api.evogb.org';
const DVYER_BASE = 'https://dv-yer-api.online';
const ORBITX_BASE = 'https://api.orbitxspace.com';
const MANCOS_BASE = 'https://mancos-api.skyultraweb.com';
const PROVIDER_TIMEOUT_MS = 18_000;

export const config = { maxDuration: 60 };

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function extractYoutubeId(input) {
  try {
    const url = new URL(input);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    let id = null;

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

function unwrap(json) {
  if (!json || typeof json !== 'object') throw new Error('Respuesta inválida del proveedor');
  if (json.ok === false || json.success === false || json.status === false) {
    throw new Error(json.message || json.error || 'El proveedor rechazó la solicitud');
  }
  return json.data ?? json.result ?? json.results ?? json.response ?? json;
}

function getDirectUrl(data) {
  const values = [
    data?.dl,
    data?.download?.url,
    data?.download,
    data?.link,
    data?.url,
    data?.media,
  ];

  for (const value of values) {
    const candidate = typeof value === 'string' ? value : value?.url;
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === 'https:' && !extractYoutubeId(candidate)) return url.toString();
    } catch {
      // Ignore malformed download links and continue checking the response.
    }
  }
  return null;
}

async function fetchJson(url, init, signal) {
  const response = await fetch(url, { ...init, signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function makeEvogbProvider(url, format, quality) {
  const key = process.env.EVOGB_KEY || process.env.EVOGB_API_KEY || 'liu-ofc';
  return async (signal) => {
    const endpoint = format === 'mp3' ? 'ytmp3' : 'ytmp4';
    const apiUrl = new URL(`${EVOGB_BASE}/dl/${endpoint}`);
    apiUrl.searchParams.set('url', url);
    if (format === 'mp4') apiUrl.searchParams.set('quality', quality);
    apiUrl.searchParams.set('key', key);
    apiUrl.searchParams.set('apikey', key);

    const json = await fetchJson(apiUrl, {
      headers: {
        Accept: 'application/json, */*',
        Authorization: `Bearer ${key}`,
        'x-api-key': key,
      },
    }, signal);
    const data = unwrap(json);
    const dlUrl = getDirectUrl(data);
    if (!dlUrl) throw new Error('EVOGB no devolvió un enlace de descarga');
    return { title: data.title || data.name, dl_url: dlUrl, source: 'evogb' };
  };
}

function makeDvyerProvider(url, format, quality) {
  const key = process.env.DVYER_API_KEY;
  if (!key) return null;
  return async (signal) => {
    const endpoint = format === 'mp3' ? 'ytmp3' : 'ytmp4';
    const apiUrl = new URL(`${DVYER_BASE}/${endpoint}`);
    apiUrl.searchParams.set('url', url);
    apiUrl.searchParams.set('apikey', key);
    apiUrl.searchParams.set('key', key);
    if (format === 'mp4') apiUrl.searchParams.set('quality', quality);

    const json = await fetchJson(apiUrl, {
      headers: { Accept: 'application/json, */*', Authorization: `Bearer ${key}`, 'x-api-key': key },
    }, signal);
    const data = unwrap(json);
    const dlUrl = getDirectUrl(data);
    if (!dlUrl) throw new Error('DVYER no devolvió un enlace de descarga');
    return { title: data.title, dl_url: dlUrl, source: 'dvyer' };
  };
}

function makeOrbitxProvider(url, format, quality) {
  const key = process.env.ORBITX_API_KEY || process.env.EVOGB_KEY || 'liu-ofc';
  return async (signal) => {
    const json = await fetchJson(`${ORBITX_BASE}/youtube`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url,
        type: format === 'mp3' ? 'audio' : 'video',
        ...(format === 'mp4' ? { quality } : {}),
      }),
    }, signal);
    const data = unwrap(json);
    let dlUrl = getDirectUrl(data);
    if (!dlUrl && Array.isArray(data?.options?.[format === 'mp3' ? 'audio' : 'video'])) {
      const options = data.options[format === 'mp3' ? 'audio' : 'video'];
      const wanted = options.find((item) =>
        item?.url && String(item.quality || item.format || '').includes(quality.replace('p', ''))
      );
      dlUrl = getDirectUrl(wanted) || getDirectUrl(options.find((item) => item?.url));
    }
    if (!dlUrl) throw new Error('OrbitX no devolvió un enlace de descarga');
    return { title: data.title, dl_url: dlUrl, source: 'orbitx' };
  };
}

function makeMancosProvider(url, format, quality) {
  const key = process.env.MANCOS_API_KEY;
  if (format !== 'mp4' || !key) return null;
  return async (signal) => {
    const json = await fetchJson(`${MANCOS_BASE}/youtube-mp4`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, quality }),
    }, signal);
    const data = unwrap(json);
    const result = data.result || data;
    const dlUrl = getDirectUrl(result);
    if (!dlUrl) throw new Error('Mancos no devolvió un enlace de descarga');
    return { title: result.title, dl_url: dlUrl, source: 'mancos-api' };
  };
}

async function download(url, format, quality) {
  const providers = [
    { name: 'evogb', run: makeEvogbProvider(url, format, quality) },
    { name: 'orbitx', run: makeOrbitxProvider(url, format, quality) },
    { name: 'dvyer', run: makeDvyerProvider(url, format, quality) },
    { name: 'mancos-api', run: makeMancosProvider(url, format, quality) },
  ].filter((provider) => provider.run);

  const controllers = [];
  const attempts = providers.map(({ name, run }) => {
    const controller = new AbortController();
    controllers.push(controller);
    const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
    return run(controller.signal)
      .then((result) => ({ ...result, source: result.source || name }))
      .catch((error) => {
        console.warn(`[download] ${name} falló: ${error.message}`);
        throw error;
      })
      .finally(() => clearTimeout(timer));
  });

  try {
    const result = await Promise.any(attempts);
    controllers.forEach((controller) => controller.abort());
    return { title: result.title || 'Descarga de YouTube', dl_url: result.dl_url, format };
  } catch {
    throw new Error('Los proveedores de descarga no están disponibles para este video.');
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Método no permitido.' });
  }

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  } catch {
    return send(res, 400, { error: 'El cuerpo de la solicitud debe ser JSON válido.' });
  }
  const inputUrl = typeof body?.url === 'string' ? body.url : '';
  const format = body?.format;
  const videoId = extractYoutubeId(inputUrl);

  if (!videoId) return send(res, 400, { error: 'Ingresa un enlace válido de YouTube.' });
  if (format !== 'mp3' && format !== 'mp4') {
    return send(res, 400, { error: 'Formato no compatible. Elige MP3 o MP4.' });
  }

  try {
    const quality = '1080';
    const result = await download(`https://www.youtube.com/watch?v=${videoId}`, format, quality);
    return send(res, 200, result);
  } catch (error) {
    console.error('[download] No se pudo obtener el enlace:', error);
    return send(res, 502, { error: error.message || 'No se pudo generar la descarga.' });
  }
}
