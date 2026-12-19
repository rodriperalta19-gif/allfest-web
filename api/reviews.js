import { json, methodNotAllowed, readJson, clientIp } from './_lib/http.js';
import { listReviews, addReview, validateReview, StorageUnavailable } from './_lib/reviews.js';

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) return true;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    try {
      const data = await listReviews();
      return json(res, 200, { ok: true, ...data }, { 'Cache-Control': 'no-store' });
    } catch (err) {
      console.error('[reviews] Error al listar:', err);
      return json(res, 500, { ok: false, error: 'No pudimos cargar las reseñas. Intentá de nuevo en un rato.' });
    }
  }

  if (req.method === 'POST') {
    let body;
    try {
      body = await readJson(req);
    } catch (err) {
      const tooLarge = err.statusCode === 413;
      return json(res, tooLarge ? 413 : 400, {
        ok: false,
        error: tooLarge ? 'El mensaje es demasiado largo.' : 'El formato del envío no es válido.',
      });
    }

    // Honeypot: los bots completan el campo oculto "website". Respondemos OK sin guardar nada.
    if (typeof body?.website === 'string' && body.website.trim() !== '') {
      return json(res, 201, { ok: true, review: null });
    }

    const { value, error } = validateReview(body);
    if (error) return json(res, 400, { ok: false, error });

    const ip = clientIp(req) || 'unknown';
    if (isRateLimited(ip)) {
      return json(res, 429, { ok: false, error: 'Enviaste muchas reseñas seguidas. Probá de nuevo en unos minutos.' });
    }

    try {
      const review = await addReview(value);
      return json(res, 201, { ok: true, review }, { 'Cache-Control': 'no-store' });
    } catch (err) {
      if (err instanceof StorageUnavailable) {
        return json(res, 503, {
          ok: false,
          error: 'Las reseñas online no están disponibles en este momento. Escribinos por WhatsApp y la sumamos.',
        });
      }
      console.error('[reviews] Error al guardar:', err);
      return json(res, 500, { ok: false, error: 'No pudimos guardar tu reseña. Probá de nuevo en un rato.' });
    }
  }

  return methodNotAllowed(res, ['GET', 'POST']);
}

