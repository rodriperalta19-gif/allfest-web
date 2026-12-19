// Reseñas: Postgres cuando hay DATABASE_URL (producción en Vercel),
// archivo JSON en desarrollo local y modo solo lectura si en Vercel falta configurar la base.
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

export function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.NEON_DATABASE_URL ||
    ''
  );
}

export function storageMode() {
  if (getDatabaseUrl()) return 'postgres';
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

/* ----------------------------- Postgres ----------------------------- */

let poolPromise = null;

async function getPool() {
  if (!poolPromise) {
    poolPromise = (async () => {
      const url = getDatabaseUrl();
      const { default: pg } = await import('pg');
      const isLocal = /@(localhost|127\.0\.0\.1)/.test(url);
      const pool = new pg.Pool({
        connectionString: url,
        max: 1,
        idleTimeoutMillis: 10000,
        connectionTimeoutMillis: 8000,
        ssl: isLocal || /sslmode=disable/.test(url) ? false : { rejectUnauthorized: false },
      });
      await ensureSchema(pool);
      return pool;
    })().catch((err) => {
      poolPromise = null;
      throw err;
    });
  }
  return poolPromise;
}

async function ensureSchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS site_reviews (
      id SERIAL PRIMARY KEY,
      name VARCHAR(40) NOT NULL,
      rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment VARCHAR(300) NOT NULL,
      approved BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  for (const seed of SEED_REVIEWS) {
    await pool.query(
      `INSERT INTO site_reviews (name, rating, comment, approved, created_at)
       SELECT $1, $2, $3, TRUE, $4
       WHERE NOT EXISTS (SELECT 1 FROM site_reviews)`,
      [seed.name, seed.rating, seed.comment, seed.createdAt],
    );
  }
}

function mapRow(row) {
  return {
    id: String(row.id),
    name: row.name,
    rating: Number(row.rating),
    comment: row.comment,
    createdAt: new Date(row.created_at).toISOString(),
  };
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
  const mode = storageMode();

  if (mode === 'postgres') {
    const pool = await getPool();
    const { rows } = await pool.query(
      `SELECT id, name, rating, comment, created_at
       FROM site_reviews
       WHERE approved = TRUE
       ORDER BY created_at DESC, id DESC
       LIMIT $1`,
      [LIST_LIMIT],
    );
    const all = rows.map(mapRow);
    const stats = await pool.query('SELECT COUNT(*)::int AS total, COALESCE(AVG(rating), 0) AS average FROM site_reviews WHERE approved = TRUE');
    return {
      reviews: all,
      total: stats.rows[0].total,
      average: Math.round(Number(stats.rows[0].average) * 10) / 10,
      storage: 'postgres',
    };
  }

  if (mode === 'file') {
    const reviews = sortNewestFirst(await readFileReviews()).slice(0, LIST_LIMIT);
    return { reviews, ...summarize(reviews), storage: 'file' };
  }

  return { reviews: SEED_REVIEWS, ...summarize(SEED_REVIEWS), storage: 'read-only' };
}

export async function addReview({ name, rating, comment }) {
  const mode = storageMode();

  if (mode === 'read-only') throw new StorageUnavailable();

  if (mode === 'postgres') {
    const pool = await getPool();
    const { rows } = await pool.query(
      `INSERT INTO site_reviews (name, rating, comment, approved)
       VALUES ($1, $2, $3, TRUE)
       RETURNING id, name, rating, comment, created_at`,
      [name, rating, comment],
    );
    return mapRow(rows[0]);
  }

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
