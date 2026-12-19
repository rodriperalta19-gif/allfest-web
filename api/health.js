import { json, methodNotAllowed } from './_lib/http.js';
import { products, store } from './_lib/catalog.js';
import { storageMode } from './_lib/reviews.js';

export default function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  return json(
    res,
    200,
    {
      ok: true,
      service: 'allfest-web',
      store: store.name,
      products: products.length,
      storage: storageMode(),
      time: new Date().toISOString(),
    },
    { 'Cache-Control': 'no-store' },
  );
}
