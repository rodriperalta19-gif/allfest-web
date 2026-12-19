import { json, methodNotAllowed } from './_lib/http.js';
import { products, categories, updatedAt, store } from './_lib/catalog.js';

export default function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);

  const url = new URL(req.url || '/', 'http://localhost');
  const category = (url.searchParams.get('category') || 'all').trim().toLowerCase();
  const featured = ['1', 'true'].includes(String(url.searchParams.get('featured') || '').toLowerCase());

  if (category !== 'all' && !categories.some((c) => c.id === category)) {
    return json(res, 400, {
      ok: false,
      error: `Categoría desconocida: ${category}`,
      categories,
    });
  }

  let items = products;
  if (featured) items = items.filter((p) => p.featured);
  if (category !== 'all') items = items.filter((p) => p.categories.includes(category));

  const productBase = `${new URL(store.storeUrl).origin}/producto/`;
  const withUrl = (p) => ({ ...p, productUrl: `${productBase}${encodeURIComponent(p.id)}` });

  return json(
    res,
    200,
    {
      ok: true,
      category,
      categories: categories.map((c) => ({
        ...c,
        count: c.id === 'all' ? products.length : products.filter((p) => p.categories.includes(c.id)).length,
      })),
      products: items.map(withUrl),
      total: items.length,
      totalProducts: products.length,
      storeUrl: store.storeUrl,
      updatedAt,
    },
    { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
  );
}
