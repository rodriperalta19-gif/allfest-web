// Catálogo y datos del local. Se importan como JSON para que Vercel los incluya en la función.
import catalog from '../_data/products.json' with { type: 'json' };
import store from '../_data/store.json' with { type: 'json' };

export const products = catalog.products;
export const categories = catalog.categories;
export const updatedAt = catalog.updatedAt;
export { store };
