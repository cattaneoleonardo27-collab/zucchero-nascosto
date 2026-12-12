import { products, TEASPOON_G, WHO_LIMIT } from './data.js';
import { buildModel } from './models.js';
import { Viewer, makeThumbnails } from './viewer.js';
import { initArea, loadPublishedProducts } from './area.js';

const ITALIAN = (value) => String(value).replace('.', ',');

const grid = document.querySelector('#product-grid');
const compareChart = document.querySelector('#compare-chart');
const dialog = document.querySelector('#product-dialog');
const dialogInfo = dialog.querySelector('[data-info]');
const dialogStage = dialog.querySelector('[data-stage]');
const heroStage = document.querySelector('.hero__stage');

let detailViewer = null;

/* ------------------------------------------------------------------ */
/* catalogo                                                            */
/* ------------------------------------------------------------------ */

const cardMarkup = (product, index) => `
  <article
    class="card"
    data-id="${product.id}"
    data-category="${product.category}"
    role="button"
    tabindex="0"
    aria-label="Apri ${product.name} in 3D"
    style="--c: ${product.theme.base}; --delay: ${index * 45}ms"
  >
    <div class="card__thumb">
      <img data-thumb="${product.id}" alt="Modello 3D di ${product.name}" loading="lazy"${product.cover ? ` src="${product.cover}"` : ''} />
      <span class="card__badge">
        <b>${ITALIAN(product.sugar)} g</b>
        <span>zuccheri</span>
      </span>
    </div>
    <div class="card__body">
      <p class="card__kind">${product.categoryLabel} · ${product.format}</p>
      <h3>${product.name}</h3>
      <div class="card__meta">
        <span>${product.sugar < TEASPOON_G ? `${ITALIAN(product.sugar)} g di zuccheri` : `${Math.round(product.sugar / TEASPOON_G)} cucchiaini`}</span>
        <i class="dot-sep" aria-hidden="true"></i>
        <span>${product.kcal ? `${product.kcal} kcal` : product.categoryLabel}</span>
      </div>
      <div class="card__cta">
        <span>Apri in 3D</span>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4 10h11M10.5 5.5 15 10l-4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </div>
    </div>
  </article>
`;

let catalog = [...products];
let activeFilter = 'tutti';

function renderGrid() {
  grid.innerHTML = catalog.map(cardMarkup).join('');
  grid.querySelectorAll('.card').forEach((card) => {
    card.hidden = activeFilter !== 'tutti' && card.dataset.category !== activeFilter;
  });
}

renderGrid();

grid.addEventListener('click', (event) => {
  const card = event.target.closest('.card');
  if (card) openProduct(card.dataset.id);
});

grid.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const card = event.target.closest('.card');
  if (!card) return;
  event.preventDefault();
  openProduct(card.dataset.id);
});

const chips = Array.from(document.querySelectorAll('.chip'));

chips.forEach((chip) => {
  chip.addEventListener('click', () => {
    chips.forEach((other) => {
      const active = other === chip;
      other.classList.toggle('is-active', active);
      other.setAttribute('aria-pressed', String(active));
    });

    activeFilter = chip.dataset.filter;
    grid.querySelectorAll('.card').forEach((card) => {
      const visible = activeFilter === 'tutti' || card.dataset.category === activeFilter;
      card.hidden = !visible;
    });
  });
});

/* miniature 3D dai modelli */
const thumbCache = new Map();

function paintThumbnails() {
  for (const [id, url] of thumbCache) {
    const img = grid.querySelector(`img[data-thumb="${id}"]`);
    if (img && !img.getAttribute('src')) img.src = url;
  }
}

async function hydrateThumbnails(list = products) {
  const missing = list.filter((product) => !thumbCache.has(product.id));
  if (!missing.length) {
    paintThumbnails();
    return;
  }

  const items = missing.map((product) => ({
    id: product.id,
    load: () => buildModel(product)
  }));

  const thumbnails = await makeThumbnails(items, 540);
  thumbnails.forEach((url, id) => {
    if (url) thumbCache.set(id, url);
  });
  paintThumbnails();
}

// Le anteprime vengono generate dopo il merge con i modelli del database:
// il file 3D giusto (Supabase) è noto solo a quel punto.

/* ------------------------------------------------------------------ */
/* area classe: modelli pubblicati dagli utenti                        */
/* ------------------------------------------------------------------ */

async function mergePublishedModels() {
  const published = await loadPublishedProducts();
  const byId = new Map(published.map((item) => [item.id, item]));

  // I modelli del catalogo vivono nel database: se la riga esiste, il file 3D
  // arriva da Supabase invece che dalla cartella locale.
  const base = products.map((product) => {
    const row = byId.get(product.id);
    return row ? { ...product, file: row.file, cover: row.cover || product.cover } : product;
  });

  const additions = published.filter((item) => !products.some((product) => product.id === item.id));
  catalog = [...base, ...additions];
  renderGrid();
  paintThumbnails();
  if (catalog.length) {
    hydrateThumbnails(catalog).catch((error) => console.warn('Anteprime 3D non disponibili:', error));
  }
}

initArea({ onPublished: mergePublishedModels });
mergePublishedModels().catch((error) => console.warn('Modelli della classe non caricati:', error));

/* ------------------------------------------------------------------ */
/* confronto                                                           */
/* ------------------------------------------------------------------ */

const maxSugar = Math.max(...products.map((product) => product.sugar));
const marker = (WHO_LIMIT / maxSugar) * 100;

compareChart.innerHTML = products
  .slice()
  .sort((a, b) => b.sugar - a.sugar)
  .map(
    (product) => `
      <div class="bar-row" style="--c: ${product.theme.base}">
        <span class="bar-row__name">${product.name}</span>
        <span class="bar-row__track">
          <span class="bar-row__fill" style="width: ${Math.max(3, (product.sugar / maxSugar) * 100).toFixed(1)}%"></span>
          <span class="bar-row__marker" style="left: ${marker.toFixed(1)}%" aria-hidden="true"></span>
        </span>
        <span class="bar-row__val">${ITALIAN(product.sugar)} g</span>
      </div>
    `
  )
  .join('');

/* ------------------------------------------------------------------ */
/* scheda prodotto                                                     */
/* ------------------------------------------------------------------ */

function openProduct(id) {
  const product = catalog.find((item) => item.id === id);
  if (!product) return;

  const cubes = Math.max(1, Math.round(product.sugar / TEASPOON_G));
  const teaspoons = Math.round((product.sugar / TEASPOON_G) * 10) / 10;

  dialogInfo.innerHTML = `
    <p class="eyebrow">${product.categoryLabel} · ${product.format}</p>
    <h2 class="dialog__title">${product.name}</h2>
    <p class="dialog__note">${product.note}</p>

    <div class="sugar-box">
      <div class="sugar-box__head">
        <span>Zuccheri per confezione</span>
        <strong>${ITALIAN(product.sugar)} g</strong>
      </div>
      <div class="cubes" aria-hidden="true">
        ${'<i class="cube"></i>'.repeat(cubes)}
      </div>
      <p class="sugar-box__legend">≈ ${cubes} zollette da 4 g · ${ITALIAN(teaspoons)} cucchiaini</p>
    </div>

    <dl class="facts">
      <div><dt>Energia</dt><dd>${product.kcal} kcal</dd></div>
      <div><dt>Zuccheri</dt><dd>${ITALIAN(product.sugar)} g</dd></div>
      <div><dt>Per 100 ${product.unit}</dt><dd>${ITALIAN(product.sugarPer100)} g</dd></div>
      <div><dt>Grassi</dt><dd>${ITALIAN(product.fat)} g</dd></div>
      <div><dt>Sale</dt><dd>${ITALIAN(product.salt)} g</dd></div>
      <div><dt>Porzione</dt><dd>${product.format}</dd></div>
    </dl>

    <p class="dialog__credit">
      Modello 3D: ${product.credit}${product.source ? ` · <a href="${product.source}" target="_blank" rel="noopener">scheda originale</a>` : ''}.
      Nome, marchio e grafica appartengono al rispettivo titolare: immagine usata a scopo didattico,
      nessuna affiliazione.
    </p>
  `;

  dialogStage.style.setProperty('--c', product.theme.base);

  dialog.showModal();
  document.body.classList.add('dialog-open');

  detailViewer?.dispose();
  detailViewer = new Viewer(dialogStage, () => buildModel(product));
}

function cleanupDialog() {
  document.body.classList.remove('dialog-open');
  detailViewer?.dispose();
  detailViewer = null;
}

function closeDialog() {
  dialog.close();
  cleanupDialog();
}

dialog.querySelector('[data-close]').addEventListener('click', closeDialog);

dialog.addEventListener('click', (event) => {
  if (event.target === dialog) closeDialog();
});

/* copre anche la chiusura con Esc */
dialog.addEventListener('close', cleanupDialog);

/* ------------------------------------------------------------------ */
/* hero                                                                */
/* ------------------------------------------------------------------ */

const heroProduct = products.find((product) => product.id === 'coca-cola') || products[0];

if (heroStage) {
  new Viewer(heroStage, () => buildModel(heroProduct));
}

/* ------------------------------------------------------------------ */
/* reveal on scroll                                                    */
/* ------------------------------------------------------------------ */

const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

if (!reduceMotion && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15 }
  );

  document.querySelectorAll('.reveal').forEach((element) => observer.observe(element));
} else {
  document.querySelectorAll('.reveal').forEach((element) => element.classList.add('is-visible'));
}
