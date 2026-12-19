// Reseñas: archivo JSON en desarrollo local y modo solo lectura si en Vercel falta configurar la base.
// El sitio hoy enlaza a Google Maps, así que la API queda solo como respaldo sin base de datos.
import { promises as fs } from 'node:fs';

const NAME_MIN = 2;
const NAME_MAX = 40;
const COMMENT_MIN = 4;
const COMMENT_MAX = 280;
const LIST_LIMIT = 50;

const SEED_REVIEWS = [
  {
    id: 'seed-1',
    name: 'Lucía M.',
    rating: 5,
    comment: 'El combo de 36 superpanchos nos salvó el cumple. ¡Pan súper fresco!',
    createdAt: '2026-11-28T18:00:00.000Z',
  },
];

export class StorageUnavailable extends Error {
  constructor(message = 'Las reseñas online no están configuradas.') {
    super(message);
    this.name = 'StorageUnavailable';
  }
}

export function storageMode() {
  if (process.env.VERCEL) return 'read-only';
  return 'file';
}

function reviewsFilePath() {
  return new URL('../../data/reviews.json', import.meta.url);
}

function clean(value) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function validateReview(input) {
  const name = clean(input?.name);
  const comment = clean(input?.comment);
  const rating = Number(input?.rating);

  if (name.length < NAME_MIN || name.length > NAME_MAX) {
    return { error: `Escribí tu nombre (entre ${NAME_MIN} y ${NAME_MAX} caracteres).` };
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { error: 'Elegí una calificación de 1 a 5 estrellas.' };
  }
  if (comment.length < COMMENT_MIN || comment.length > COMMENT_MAX) {
    return { error: `Tu comentario debe tener entre ${COMMENT_MIN} y ${COMMENT_MAX} caracteres.` };
  }
  return { value: { name, rating, comment } };
}

function summarize(reviews) {
  const total = reviews.length;
  const average = total ? Math.round((reviews.reduce((acc, r) => acc + r.rating, 0) / total) * 10) / 10 : 0;
  return { total, average };
}

/* ------------------------------- Archivo ------------------------------ */

async function readFileReviews() {
  try {
    const raw = await fs.readFile(reviewsFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [...SEED_REVIEWS];
    throw err;
  }
}

async function writeFileReviews(reviews) {
  await fs.writeFile(reviewsFilePath(), JSON.stringify(reviews, null, 2), 'utf8');
}

/* ------------------------------- Público ------------------------------ */

function sortNewestFirst(reviews) {
  return [...reviews].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function listReviews() {
  if (storageMode() === 'file') {
    const reviews = sortNewestFirst(await readFileReviews()).slice(0, LIST_LIMIT);
    return { reviews, ...summarize(reviews), storage: 'file' };
  }

  return { reviews: SEED_REVIEWS, ...summarize(SEED_REVIEWS), storage: 'read-only' };
}

export async function addReview({ name, rating, comment }) {
  if (storageMode() === 'read-only') throw new StorageUnavailable();

  const reviews = await readFileReviews();
  const review = {
    id: `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    rating,
    comment,
    createdAt: new Date().toISOString(),
  };
  reviews.push(review);
  await writeFileReviews(reviews);
  return review;
}
