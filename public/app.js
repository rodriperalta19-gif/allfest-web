/* All Fest · frontend que consume la API (/api/products, /api/reviews, /api/status) */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const ARS = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
  const formatARS = (value) => ARS.format(Number(value) || 0).replace(/[\s\u00a0]/g, '');
  const escapeHtml = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  const state = {
    storeUrl: 'https://almaorders.com.ar/tienda/allfest',
    categories: [],
    activeCategory: 'all',
    products: [],
    totalProducts: 0,
    requestId: 0,
    reviewsRequestId: 0,
    selectedRating: 5,
    submitting: false,
    offerApplied: false,
    status: null,
  };

  /* ----------------------------- Aparición al scroll ----------------------------- */

  const revealObserver =
    'IntersectionObserver' in window
      ? new IntersectionObserver(
          (entries, observer) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              entry.target.classList.add('is-visible');
              observer.unobserve(entry.target);
            });
          },
          { threshold: 0.1, rootMargin: '0px 0px -36px 0px' },
        )
      : null;

  function observeReveals(root = document) {
    $$('.reveal', root).forEach((el) => {
      if (el.classList.contains('is-visible')) return;
      if (revealObserver) revealObserver.observe(el);
      else el.classList.add('is-visible');
    });
  }

  /* ---------------------------------- Header ---------------------------------- */

  function initHeader() {
    const header = $('#site-header');
    const toggle = $('#menu-toggle');
    const menu = $('#mobile-menu');
    if (!header) return;

    const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    if (toggle && menu) {
      const setMenu = (open) => {
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Cerrar menú de navegación' : 'Abrir menú de navegación');
        menu.hidden = !open;
      };
      setMenu(false);
      toggle.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
      $$('#mobile-menu a').forEach((link) => link.addEventListener('click', () => setMenu(false)));
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') setMenu(false);
      });
      window.addEventListener('resize', () => {
        if (window.innerWidth >= 768) setMenu(false);
      });
    }

    // Scrollspy: marca el link activo según la sección visible
    const sections = ['inicio', 'catalogo', 'nosotros', 'oferta', 'contacto']
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    if (!sections.length) return;
    let ticking = false;
    const updateActive = () => {
      ticking = false;
      const y = window.scrollY + 150;
      let current = sections[0].id;
      for (const section of sections) {
        if (section.offsetTop <= y) current = section.id;
      }
      $$('[data-nav]').forEach((link) => {
        link.classList.toggle('is-active', link.getAttribute('href') === `#${current}`);
      });
    };
    const requestUpdate = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(updateActive);
    };
    updateActive();
    window.addEventListener('scroll', requestUpdate, { passive: true });
  }

  /* ------------------------------ Estado de atención ------------------------------ */

  async function loadStatus() {
    try {
      const res = await fetch('/api/status', { headers: { Accept: 'application/json' } });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || `Error ${res.status}`);
      state.status = data;
      const chip = $('#open-status');
      if (chip) chip.textContent = `San Rafael, Mendoza · ${data.label}`;
      const dot = $('#status-dot');
      if (dot) dot.classList.toggle('is-closed', !data.open);
      applySchedule(data);
    } catch (error) {
      console.warn('[estado] No se pudo cargar el estado de atención:', error);
    }
  }

  function applySchedule(status) {
    const el = $('#schedule-stat');
    if (!el || !Array.isArray(status?.schedule)) return;
    const openDays = status.schedule.filter((d) => !d.closed);
    const closedDays = status.schedule.filter((d) => d.closed).map((d) => d.name.toLowerCase());
    const hours = [...new Set(openDays.map((d) => d.hours))];
    if (hours.length !== 1) return;
    const compact = hours[0].replace(/(\d{2}):00/g, (_, h) => String(Number(h)));
    let text = `${compact} hs`;
    if (closedDays.length === 1) {
      const name = closedDays[0];
      text += ` · ${name.charAt(0).toUpperCase()}${name.slice(1)} cerrado`;
    } else if (closedDays.length > 1) {
      text += ` · cerrado ${closedDays.join(', ')}`;
    }
    el.textContent = text;
  }

  /* ---------------------------------- Catálogo ---------------------------------- */

  function productCard(product) {
    const discount = product.originalPrice && product.discount ? Math.round(product.discount) : null;
    const badge = discount
      ? `<span class="absolute top-2 left-2 z-10 px-2.5 py-0.5 rounded-full bg-brand-yellow text-light-on-tertiary-container font-body text-label-sm tabular-nums shadow-sm">-${discount}%</span>`
      : '';
    const oldPrice = product.originalPrice
      ? `<span class="font-body text-label-md text-light-outline line-through tabular-nums">${formatARS(product.originalPrice)}</span>`
      : '';

    return `
      <article class="product-card reveal h-full bg-light-surface-container-lowest rounded-md p-gutter-md shadow-sm border border-light-outline-variant flex flex-col justify-between gap-gutter-md hover:border-light-primary" data-category="${escapeHtml(product.category || '')}">
        <div class="flex flex-col gap-gutter-sm">
          <div class="media-hover h-44 bg-white">
            <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" width="640" height="800" loading="lazy" decoding="async" class="w-full h-44 object-contain">
            ${badge}
            <div class="media-overlay">
              <span class="media-caption"><span class="material-symbols-outlined text-body-md" aria-hidden="true">shopping_bag</span> Pedir en Alma Orders</span>
            </div>
          </div>
          <h3 class="font-body text-title-md text-light-on-surface line-clamp-2">${escapeHtml(product.name)}</h3>
          <p class="font-body text-body-md text-light-on-surface-variant line-clamp-3">${escapeHtml(product.description)}</p>
        </div>
        <footer class="flex flex-col gap-gutter-sm pt-2 border-t border-light-outline-variant">
          <div class="flex items-center justify-between gap-gutter-xs">
            <div class="flex items-baseline gap-gutter-xs">
              <span class="font-body text-title-lg text-light-primary tabular-nums">${formatARS(product.price)}</span>
              ${oldPrice}
            </div>
            <img src="/images/alma-orders.png" alt="Alma Orders" width="90" height="24" loading="lazy" class="h-4 w-auto object-contain shrink-0">
          </div>
          <a href="${escapeHtml(state.storeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-shine w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-2 rounded-full bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container transition-colors duration-state-change">
            <span class="material-symbols-outlined text-body-md" aria-hidden="true">shopping_bag</span>
            <span>Pedir en Alma Orders</span>
          </a>
        </footer>
      </article>`;
  }

  function renderTabs() {
    const wrap = $('#category-tabs');
    if (!wrap || !state.categories.length) return;
    wrap.innerHTML = state.categories
      .map((category) => {
        const active = category.id === state.activeCategory;
        const cls = active
          ? 'bg-light-primary text-light-on-primary shadow-sm'
          : 'bg-light-surface-container text-light-on-surface-variant hover:bg-light-surface-container-high';
        const count = typeof category.count === 'number' ? ` <span class="opacity-70 tabular-nums">(${category.count})</span>` : '';
        return `<button type="button" data-category="${escapeHtml(category.id)}" aria-pressed="${active}" class="px-gutter-md py-2 rounded-full font-body text-label-md transition-colors duration-state-change cursor-pointer ${cls}">${escapeHtml(category.label)}${count}</button>`;
      })
      .join('');
  }

  function renderProducts() {
    const grid = $('#product-grid');
    if (!grid) return;
    if (!state.products.length) {
      grid.innerHTML = '<p class="col-span-full text-center font-body text-body-md text-light-on-surface-variant py-10">No hay productos en esta categoría por ahora.</p>';
    } else {
      grid.innerHTML = state.products.map(productCard).join('');
    }
    grid.setAttribute('aria-busy', 'false');
    observeReveals(grid);
  }

  function applyOfferAndStats() {
    if (!state.products.length || state.offerApplied) return;
    state.offerApplied = true;

    const total = state.totalProducts || state.products.length;
    const trustCount = $('#trust-product-count');
    if (trustCount) trustCount.textContent = `${total} productos online`;
    const statCount = $('#stat-product-count');
    if (statCount) statCount.textContent = String(total);
    const ctaCount = $('#cta-product-count');
    if (ctaCount) ctaCount.textContent = String(total);
    $$('.js-product-count').forEach((el) => {
      el.textContent = String(total);
    });

    const maxDiscount = state.products.reduce((max, product) => Math.max(max, Number(product.discount) || 0), 0);
    const maxDiscountEl = $('#max-discount');
    if (maxDiscountEl && maxDiscount > 0) maxDiscountEl.textContent = `${maxDiscount}%`;

    const offer = state.products.find((product) => product.offer) || state.products.find((product) => product.originalPrice);
    if (offer) {
      const titleEl = $('#offer-title');
      if (titleEl) titleEl.textContent = `¡Oferta Especial: ${offer.name.replace(/^Promo\s+/i, '')}!`;
      const descEl = $('#offer-desc');
      if (descEl) {
        const desc = String(offer.description || '').replace(/[.\s]+$/, '');
        let text = `Llevate ${desc} por ${formatARS(offer.price)}`;
        if (offer.originalPrice) {
          text += ` (antes ${formatARS(offer.originalPrice)}, ¡ahorrás ${formatARS(offer.originalPrice - offer.price)}!)`;
        } else {
          text += '.';
        }
        descEl.textContent = text;
      }
    }
  }

  async function loadProducts(category) {
    const requestId = ++state.requestId;
    state.activeCategory = category;
    renderTabs();

    const grid = $('#product-grid');
    const statusEl = $('#catalog-status');
    if (!grid) return;
    grid.setAttribute('aria-busy', 'true');
    grid.classList.add('opacity-60', 'pointer-events-none');
    if (statusEl) statusEl.textContent = 'Cargando productos…';

    try {
      const res = await fetch(`/api/products?category=${encodeURIComponent(category)}`, { headers: { Accept: 'application/json' } });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || `Error ${res.status}`);
      if (requestId !== state.requestId) return;

      state.categories = data.categories || state.categories;
      state.products = Array.isArray(data.products) ? data.products : [];
      state.totalProducts = Number(data.totalProducts) || state.products.length;
      if (data.storeUrl) state.storeUrl = data.storeUrl;

      renderTabs();
      renderProducts();
      applyOfferAndStats();
      if (statusEl) {
        statusEl.textContent = `${state.products.length} ${state.products.length === 1 ? 'producto' : 'productos'} de ${state.totalProducts}.`;
      }
    } catch (error) {
      if (requestId !== state.requestId) return;
      console.error('[catalogo] Error al cargar productos:', error);
      if (statusEl) statusEl.textContent = 'No pudimos cargar el catálogo.';
      grid.innerHTML = `
        <div class="col-span-full flex flex-col items-center gap-gutter-md py-12 text-center">
          <p class="font-body text-body-md text-light-on-surface-variant">No pudimos cargar los productos en este momento.</p>
          <button type="button" data-retry class="btn-lift inline-flex items-center gap-gutter-xs px-gutter-lg py-2.5 rounded-full bg-light-primary text-light-on-primary font-body text-label-lg cursor-pointer">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">refresh</span>
            Reintentar
          </button>
        </div>`;
      grid.setAttribute('aria-busy', 'false');
    } finally {
      if (requestId === state.requestId) grid.classList.remove('opacity-60', 'pointer-events-none');
    }
  }

  function initCatalogEvents() {
    const tabs = $('#category-tabs');
    if (tabs) {
      tabs.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-category]');
        if (!button) return;
        const category = button.dataset.category;
        if (!category || category === state.activeCategory) return;
        loadProducts(category);
      });
    }
    const grid = $('#product-grid');
    if (grid) {
      grid.addEventListener('click', (event) => {
        if (event.target.closest('[data-retry]')) loadProducts(state.activeCategory);
      });
    }
  }

  /* ---------------------------------- Reseñas ---------------------------------- */

  function relativeDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const days = Math.round((startOfToday - startOfDate) / 86400000);
    if (days <= 0) return 'hoy';
    if (days === 1) return 'ayer';
    if (days < 7) return `hace ${days} días`;
    if (days < 30) {
      const weeks = Math.floor(days / 7);
      return `hace ${weeks} ${weeks === 1 ? 'semana' : 'semanas'}`;
    }
    return date.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
  }

  function reviewItem(review) {
    const rating = Math.min(5, Math.max(1, Number(review.rating) || 5));
    const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
    return `
      <div class="review-item rounded-sm bg-light-surface-container-low p-3 border border-light-outline-variant/70">
        <div class="flex items-center justify-between gap-2 mb-1">
          <span class="text-brand-orange text-label-md tracking-tight" aria-label="${rating} de 5 estrellas">${stars}</span>
          <time class="font-body text-label-md text-light-outline" datetime="${escapeHtml(review.createdAt)}">${escapeHtml(relativeDate(review.createdAt))}</time>
        </div>
        <p class="font-body text-label-md text-light-on-surface-variant">“${escapeHtml(review.comment)}” — <strong class="text-light-on-surface">${escapeHtml(review.name)}</strong></p>
      </div>`;
  }

  function renderReviews(data) {
    const summary = $('#reviews-summary');
    const list = $('#reviews-list');
    if (!summary || !list) return;
    const reviews = Array.isArray(data.reviews) ? data.reviews : [];
    const total = Number(data.total) || reviews.length;

    if (!total) {
      summary.textContent = 'Todavía no hay reseñas. ¡Dejá la primera!';
    } else {
      const average = Number(data.average || 0).toFixed(1).replace('.', ',');
      summary.innerHTML = `<span class="material-symbols-outlined text-body-md text-brand-orange" style="font-variation-settings: 'FILL' 1;" aria-hidden="true">star</span><strong class="text-light-on-surface tabular-nums">${average}</strong> · ${total} ${total === 1 ? 'reseña' : 'reseñas'}`;
    }
    list.innerHTML = reviews.map(reviewItem).join('');
  }

  async function loadReviews() {
    const requestId = ++state.reviewsRequestId;
    const summary = $('#reviews-summary');
    try {
      const res = await fetch('/api/reviews', { headers: { Accept: 'application/json' } });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || `Error ${res.status}`);
      if (requestId !== state.reviewsRequestId) return;
      renderReviews(data);
    } catch (error) {
      if (requestId !== state.reviewsRequestId) return;
      console.warn('[reseñas] No se pudieron cargar:', error);
      if (summary) summary.textContent = 'No pudimos cargar las reseñas. Probá recargar la página.';
      const list = $('#reviews-list');
      if (list) list.innerHTML = '';
    }
  }

  function initReviewForm() {
    const form = $('#review-form');
    const starButtons = $$('.star-btn');
    const ratingLabel = $('#rating-label');
    if (!form) return;

    const paintStars = (value) => {
      if (ratingLabel) ratingLabel.textContent = `${value} de 5`;
      starButtons.forEach((button) => {
        const rating = Number(button.dataset.rating || 0);
        const filled = rating <= value;
        const icon = button.querySelector('.material-symbols-outlined');
        if (icon) icon.style.fontVariationSettings = filled ? "'FILL' 1" : "'FILL' 0";
        button.classList.toggle('text-brand-orange', filled);
        button.classList.toggle('text-light-outline-variant', !filled);
      });
    };

    starButtons.forEach((button) => {
      button.addEventListener('click', () => {
        state.selectedRating = Number(button.dataset.rating || 5);
        paintStars(state.selectedRating);
      });
      button.addEventListener('mouseenter', () => paintStars(Number(button.dataset.rating || 5)));
    });
    const starGroup = starButtons[0]?.closest('[role="group"]');
    if (starGroup) starGroup.addEventListener('mouseleave', () => paintStars(state.selectedRating));
    paintStars(state.selectedRating);

    const nameInput = $('#reviewer-name');
    const commentInput = $('#reviewer-comment');
    const websiteInput = $('#review-website');
    const messageEl = $('#review-message');
    const button = $('#review-submit');
    const icon = $('#submit-icon');
    const label = $('#submit-label');

    const showError = (text) => {
      if (!messageEl) return;
      messageEl.textContent = text;
      messageEl.classList.remove('hidden');
    };
    const clearError = () => {
      if (!messageEl) return;
      messageEl.textContent = '';
      messageEl.classList.add('hidden');
    };

    const resetButton = () => {
      if (!button) return;
      button.disabled = false;
      button.classList.remove('is-loading', 'is-success', 'is-error');
      if (icon) icon.textContent = 'rate_review';
      if (label) label.textContent = 'Enviar reseña';
    };

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (state.submitting) return;
      clearError();

      const name = nameInput ? nameInput.value.trim().replace(/\s+/g, ' ') : '';
      const comment = commentInput ? commentInput.value.trim().replace(/\s+/g, ' ') : '';
      if (name.length < 2 || name.length > 40) {
        showError('Escribí tu nombre (entre 2 y 40 caracteres).');
        if (nameInput) nameInput.focus();
        return;
      }
      if (comment.length < 4) {
        showError('Contanos un poco más de tu experiencia (al menos 4 caracteres).');
        if (commentInput) commentInput.focus();
        return;
      }
      if (comment.length > 280) {
        showError('El comentario puede tener hasta 280 caracteres.');
        if (commentInput) commentInput.focus();
        return;
      }

      state.submitting = true;
      if (button) {
        button.disabled = true;
        button.classList.remove('is-success', 'is-error');
        button.classList.add('is-loading');
      }
      if (icon) icon.textContent = 'sync';
      if (label) label.textContent = 'Enviando…';

      try {
        const res = await fetch('/api/reviews', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            name,
            rating: state.selectedRating,
            comment,
            website: websiteInput ? websiteInput.value : '',
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) throw new Error(data?.error || 'No pudimos guardar tu reseña. Probá de nuevo en un rato.');

        if (button) {
          button.classList.remove('is-loading');
          button.classList.add('is-success');
        }
        if (icon) icon.textContent = 'check_circle';
        if (label) label.textContent = '¡Reseña enviada!';
        form.reset();
        state.selectedRating = 5;
        paintStars(5);
        await loadReviews();
        window.setTimeout(resetButton, 2600);
      } catch (error) {
        if (button) {
          button.classList.remove('is-loading');
          button.classList.add('is-error');
        }
        if (icon) icon.textContent = 'error';
        if (label) label.textContent = 'No se pudo enviar';
        showError(error?.message || 'No pudimos guardar tu reseña. Probá de nuevo en un rato.');
        window.setTimeout(resetButton, 2400);
      } finally {
        state.submitting = false;
      }
    });
  }

  /* ---------------------------------- Inicio ---------------------------------- */

  initHeader();
  initCatalogEvents();
  initReviewForm();
  observeReveals();
  loadStatus();
  loadReviews();
  loadProducts('all');
})();
