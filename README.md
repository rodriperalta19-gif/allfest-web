# All Fest — sitio oficial + backend

Sitio web de **All Fest** (San Rafael, Mendoza) con backend serverless. El catálogo, las reseñas y el estado de atención salen de una API real; los pedidos se completan en la tienda oficial de Alma Orders.

## Qué incluye

- **Frontend** (`public/`): landing rediseñada a partir del diseño de Stitch, con efectos adaptados de la carpeta de referencia (navbar glass, brillo en links, borde eléctrico animado en hero y oferta, hover de imágenes, botón de menú móvil tipo toggle con LED, aparición al hacer scroll).
- **Catálogo real**: 40 productos con fotos, categorías y descuentos tomados de la tienda de Alma Orders (`/tienda/allfest`). Sin precios en la página: cada tarjeta lleva a la ficha del producto en Alma Orders (`https://almaorders.com.ar/producto/<id>`), donde está el precio actualizado.
- **Reseñas**: el botón del pie lleva a la ficha de All Fest en Google Maps para dejar una reseña ahí. La API `/api/reviews` sigue disponible (Postgres en producción o `data/reviews.json` en local) por si se quiere reactivar el formulario propio.
- **Estado de atención**: se calcula en vivo con el horario real (lun a sáb, 9–13 y 16:45–21 hs; domingo cerrado) en zona `America/Argentina/Mendoza`.
- **Oferta destacada**: el banner de oferta y los contadores se completan con los datos del catálogo.

## Estructura

```
api/                 Funciones serverless (Vercel)
  _data/             products.json (catálogo) y store.json (datos del local)
  _lib/              http.js, catalog.js, reviews.js (Postgres + archivo local)
  products.js        GET  /api/products?category=promos|burgers|panchos|snacks|aderezos
  reviews.js         GET/POST /api/reviews (disponible; el sitio hoy enlaza a Google Maps)
  status.js          GET  /api/status
  health.js          GET  /api/health
data/reviews.json    Reseñas en desarrollo local (se crea/actualiza solo)
public/              index.html, app.js, styles.css (generado), images/
src/app.css          Tailwind + estilos de efectos (fuente de public/styles.css)
tailwind.config.js   Tokens del diseño (colores, tipografías, espacios)
scripts/dev-server.mjs  Servidor local: estáticos + /api sin dependencias (fuera de la raíz para que Vercel no lo detecte como app de servidor)
vercel.json          Build, carpeta de salida y headers de seguridad
```

## Correr en local

Requisitos: Node.js 22 y npm.

```bash
npm install
npm run dev          # http://127.0.0.1:3000
```

- Si cambiás estilos en `src/app.css` o clases en `public/`, regenerá el CSS con `npm run build` (o `npm run dev:css` para que se recompile solo).
- En local las reseñas se guardan en `data/reviews.json` (sin base de datos).
- Para probar con Postgres en local, copiá `.env.example` a `.env`, completá `DATABASE_URL` y cargala en tu terminal antes de `npm run dev`.

## API

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/health` | Estado del servicio y del almacenamiento (`file`, `postgres` o `read-only`). |
| GET | `/api/products?category=promos` | Catálogo filtrado. Categorías: `all`, `promos`, `burgers`, `panchos`, `snacks`, `aderezos`. Acepta `featured=1`. |
| GET | `/api/status` | Abierto/cerrado ahora, próximo horario y cronograma semanal. |
| GET | `/api/reviews` | Reseñas aprobadas, promedio y total. |
| POST | `/api/reviews` | Crea una reseña: `{ name, rating (1-5), comment }`. Valida, limita envíos por IP y descarta bots con un campo trampa. |

## Subir a GitHub

El repositorio ya está inicializado y con el primer commit.

1. Creá un repositorio vacío en GitHub (sin README ni .gitignore), por ejemplo `allfest-web`.
2. En la carpeta del proyecto:

```bash
git remote add origin https://github.com/TU-USUARIO/allfest-web.git
git push -u origin main
```

## Publicar en Vercel

1. Entrá a [vercel.com](https://vercel.com) e iniciá sesión con GitHub.
2. **Add New → Project** y elegí el repositorio `allfest-web`.
3. Vercel lee `vercel.json`: comando de build `npm run build`, salida `public`. No cambies el framework (dejá **Other**).
4. **Base de datos (opcional)**: hoy las reseñas se dejan en Google Maps y no se necesita base. Solo hace falta si se reactiva el formulario propio:
   - En el proyecto de Vercel: pestaña **Storage → Create / Neon (Postgres)** con el plan gratuito.
   - Conectala al proyecto. Vercel agrega sola la variable `DATABASE_URL` (o `POSTGRES_URL`).
   - No hace falta crear tablas: la API crea `site_reviews` y carga la primera reseña la primera vez que se usa.
   - Si no conectás la base, el sitio igual funciona: las reseñas vuelven a modo lectura (se muestra la reseña inicial y el formulario avisa que no está disponible).
5. **Deploy**. Cada `git push` a `main` vuelve a publicar solo.

## Conectar tu dominio (comprado en NIC Argentina)

NIC no tiene panel de registros A/CNAME: el dominio se conecta delegando los DNS a Vercel.

1. En el proyecto de Vercel: **Settings → Domains → Add** y escribí tu dominio (por ejemplo `allfest.com.ar`). Repetí con `www.allfest.com.ar` si lo querés también.
2. Vercel te dice qué falta. Elegí la opción de **nameservers** (servidores DNS): `ns1.vercel-dns.com` y `ns2.vercel-dns.com`.
3. En NIC (nic.ar): **Ingreso** con CUIT/CUIL y Clave Fiscal, o ID y contraseña → **NICar - Registros, Renovaciones y Otras Operaciones → Iniciar Trámite** → elegí el dominio → **Delegar** → **Agregar una nueva delegación**.
4. Cargá `ns1.vercel-dns.com`, guardá, y agregá `ns2.vercel-dns.com`. Presioná **Ejecutar Cambios**.
5. Esperá la verificación (de minutos a algunas horas; NIC suele activarlo en el día). Vercel emite el certificado HTTPS solo.
6. Verificá que `https://tu-dominio` cargue el sitio y que `/api/health` responda `"ok":true`.

## Actualizar catálogo y oferta

Los productos y horarios están en `api/_data/products.json` y `api/_data/store.json`. Si cambian productos, descuentos u horarios en Alma Orders, se actualizan esos archivos (o se vuelve a leer la API pública de Alma Orders) y se hace commit + push. La página no muestra precios, así que no hace falta tocarla cuando cambian. El enlace a cada producto se arma con su `id` de Alma Orders (`/api/products` devuelve `productUrl`).
