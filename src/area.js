import {
  isConfigured,
  getSession,
  onAuthChange,
  signIn,
  signUp,
  signOut,
  getProfile,
  ensureProfile,
  fetchPublishedModels,
  fetchMyModels,
  fetchPendingModels,
  uploadFile,
  createModel,
  reviewModel,
  publicFileUrl,
  getBoard,
  saveBoard,
  listComments,
  addComment
} from './api.js';
import { moderateSubmission } from './moderation.js';

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);

const STATUS_LABEL = {
  check: 'In verifica',
  auto_rejected: 'Bloccato dalla verifica automatica',
  pending: 'In attesa dell’admin',
  published: 'Pubblicato',
  rejected: 'Rifiutato'
};

const state = {
  session: null,
  profile: null,
  view: 'carica',
  board: null,
  boardTimer: null,
  commentsTimer: null,
  onPublished: null
};

/* ------------------------------------------------------------------ */
/* canvas                                                              */
/* ------------------------------------------------------------------ */

const BOARD_W = 1200;
const BOARD_H = 720;

const board = {
  data: { strokes: [], images: [] },
  canvas: null,
  ctx: null,
  tool: { color: '#15171b', width: 5, erase: false },
  current: null,
  dragging: null,
  images: new Map(),
  dirty: false
};

function boardRedraw() {
  const { ctx } = board;
  if (!ctx) return;
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, BOARD_W, BOARD_H);

  for (const stroke of board.data.strokes) {
    ctx.strokeStyle = stroke.c;
    ctx.lineWidth = stroke.w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    stroke.p.forEach((point, index) => {
      const x = Array.isArray(point) ? point[0] : point.x;
      const y = Array.isArray(point) ? point[1] : point.y;
      if (index) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    if (stroke.p.length === 1) {
      const only = stroke.p[0];
      ctx.lineTo((Array.isArray(only) ? only[0] : only.x) + 0.1, Array.isArray(only) ? only[1] : only.y);
    }
    ctx.stroke();
  }

  for (const item of board.data.images) {
    let img = board.images.get(item.u);
    if (!img) {
      img = new Image();
      img.onload = () => {
        if (!item.h && item.w) item.h = (item.w * img.naturalHeight) / img.naturalWidth;
        boardRedraw();
      };
      img.src = item.u;
      board.images.set(item.u, img);
    }
    if (img.complete && img.naturalWidth) ctx.drawImage(img, item.x, item.y, item.w, item.h || item.w);
  }
}

function boardPoint(event) {
  const rect = board.canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) * BOARD_W) / rect.width,
    y: ((event.clientY - rect.top) * BOARD_H) / rect.height
  };
}

function boardDirty() {
  board.dirty = true;
  const status = document.querySelector('#board-status');
  if (status) status.textContent = 'Modifiche non salvate';
}

function boardPointerDown(event) {
  if (!state.session || !board.canvas) return;
  event.preventDefault();
  const point = boardPoint(event);
  try {
    board.canvas.setPointerCapture(event.pointerId);
  } catch {
    /* evento sintetico o pointer già rilasciato */
  }

  const hit = [...board.data.images]
    .reverse()
    .find((item) => point.x >= item.x && point.x <= item.x + item.w && point.y >= item.y && point.y <= item.y + (item.h || item.w));

  if (hit && !board.tool.erase) {
    board.dragging = { item: hit, dx: point.x - hit.x, dy: point.y - hit.y };
    return;
  }

  board.current = { c: board.tool.erase ? '#fffdf8' : board.tool.color, w: board.tool.width, p: [[point.x, point.y]] };
  board.data.strokes.push(board.current);
  boardDirty();
}

function boardPointerMove(event) {
  if (board.dragging) {
    const point = boardPoint(event);
    board.dragging.item.x = point.x - board.dragging.dx;
    board.dragging.item.y = point.y - board.dragging.dy;
    boardDirty();
    boardRedraw();
    return;
  }
  if (!board.current) return;
  const point = boardPoint(event);
  board.current.p.push([point.x, point.y]);
  boardRedraw();
}

function boardPointerUp() {
  board.current = null;
  board.dragging = null;
}

/* ------------------------------------------------------------------ */
/* viste                                                               */
/* ------------------------------------------------------------------ */

function authView() {
  return `
    <div class="area-card">
      <h3>Accedi o crea un account</h3>
      <p class="area-muted">
        Il <strong>primo account registrato diventa amministratore</strong> e approva i contenuti.
        Gli altri account possono proporre modelli 3D e scrivere sul cartellone.
      </p>
      <form id="auth-form" class="area-form">
        <label>Email <input type="email" name="email" autocomplete="email" required /></label>
        <label>Password <input type="password" name="password" minlength="6" autocomplete="current-password" required /></label>
        <label id="name-row" hidden>Nome visualizzato <input type="text" name="display_name" maxlength="40" /></label>
        <div class="area-form__actions">
          <button class="btn btn--primary" type="submit" data-mode="login">Accedi</button>
          <button class="btn btn--ghost" type="submit" data-mode="register">Registrati</button>
        </div>
      </form>
      <p class="area-msg" id="area-msg" role="status"></p>
    </div>
  `;
}

function uploadView() {
  return `
    <div class="area-grid">
      <div class="area-card">
        <h3>Proponi un modello 3D</h3>
        <p class="area-muted">
          Ogni proposta passa prima da un controllo automatico, poi dall’approvazione dell’admin:
          solo dopo compare nel catalogo pubblico.
        </p>
        <form id="upload-form" class="area-form">
          <label>Titolo <input name="title" maxlength="80" required /></label>
          <label>Descrizione
            <textarea name="description" rows="4" maxlength="800" required
              placeholder="Cosa mostra il modello e quali valori nutrizionali riporta?"></textarea>
          </label>
          <div class="area-form__row">
            <label>Categoria
              <select name="category">
                <option value="bibite">Bevanda</option>
                <option value="snack">Snack</option>
              </select>
            </label>
            <label>Formato <input name="format" maxlength="40" placeholder="Lattina 330 ml" /></label>
          </div>
          <div class="area-form__row">
            <label>Zuccheri per confezione (g) <input name="sugar" type="number" step="0.1" min="0" /></label>
            <label>Unità
              <select name="unit">
                <option value="ml">ml</option>
                <option value="g">g</option>
              </select>
            </label>
          </div>
          <div class="area-form__row">
            <label>Licenza del modello
              <select name="license" required>
                <option value="">Scegli…</option>
                <option value="CC0 1.0">CC0 1.0 (pubblico dominio)</option>
                <option value="CC BY 4.0">CC BY 4.0</option>
                <option value="CC BY-SA 4.0">CC BY-SA 4.0</option>
                <option value="Opera propria">Opera propria</option>
              </select>
            </label>
            <label>Fonte / link <input name="source_url" type="url" placeholder="https://sketchfab.com/…" /></label>
          </div>
          <label>File del modello (.glb, max 25 MB) <input name="file" type="file" accept=".glb,model/gltf-binary" required /></label>
          <label>Copertina (immagine, opzionale) <input name="cover" type="file" accept="image/*" /></label>
          <div class="area-form__actions">
            <button class="btn btn--primary" type="submit">Invia proposta</button>
          </div>
        </form>
        <p class="area-msg" id="area-msg" role="status"></p>
      </div>
      <div class="area-card">
        <h3>Le mie proposte</h3>
        <div id="my-models" class="area-list"><p class="area-muted">Caricamento…</p></div>
      </div>
    </div>
  `;
}

function adminView() {
  return `
    <div class="area-card">
      <h3>Proposte da approvare</h3>
      <p class="area-muted">Controlla testo, licenza e modello. Solo dopo l’approvazione la scheda entra nel catalogo.</p>
      <div id="pending-models" class="area-list"><p class="area-muted">Caricamento…</p></div>
      <p class="area-msg" id="area-msg" role="status"></p>
    </div>
  `;
}

function boardView() {
  const readOnly = !state.session;
  return `
    <div class="board">
      <div class="board__main">
        <div class="board__toolbar">
          <span class="board__label">Disegna</span>
          <div class="board__colors">
            ${['#15171b', '#c4102b', '#1f7a55', '#0b4fa8', '#e58a1a']
              .map(
                (color, index) =>
                  `<button type="button" class="board__swatch${index === 0 ? ' is-active' : ''}" data-color="${color}" style="--sw:${color}" aria-label="Colore ${color}"></button>`
              )
              .join('')}
          </div>
          <label class="board__width">Spessore
            <input id="board-width" type="range" min="2" max="24" value="5" />
          </label>
          <button type="button" class="btn btn--ghost btn--small" id="board-eraser">Gomma</button>
          <button type="button" class="btn btn--ghost btn--small" id="board-undo">Annulla</button>
          <button type="button" class="btn btn--ghost btn--small" id="board-clear">Svuota</button>
          <label class="btn btn--ghost btn--small board__file">
            Aggiungi foto
            <input id="board-photo" type="file" accept="image/*" hidden />
          </label>
          <button type="button" class="btn btn--primary btn--small" id="board-save" ${readOnly ? 'disabled' : ''}>Salva</button>
          <span class="board__status" id="board-status">${readOnly ? 'Accedi per modificare' : 'Salvato'}</span>
        </div>
        <canvas id="board-canvas" width="${BOARD_W}" height="${BOARD_H}" aria-label="Cartellone condiviso"></canvas>
      </div>
      <aside class="board__side">
        <h3>Commenti</h3>
        <div id="board-comments" class="board__comments"><p class="area-muted">Caricamento…</p></div>
        <form id="comment-form" class="area-form">
          <label>Scrivi un commento
            <textarea name="body" rows="3" maxlength="800" required ${readOnly ? 'disabled' : ''}></textarea>
          </label>
          <button class="btn btn--primary btn--small" type="submit" ${readOnly ? 'disabled' : ''}>Pubblica</button>
        </form>
        <p class="area-msg" id="comment-msg" role="status"></p>
      </aside>
    </div>
  `;
}

/* ------------------------------------------------------------------ */
/* rendering                                                           */
/* ------------------------------------------------------------------ */

const areaDialog = () => document.querySelector('#area-dialog');

function renderAccount() {
  const box = document.querySelector('#area-account');
  if (!box) return;

  if (!isConfigured) {
    box.innerHTML = `<p class="area-muted">Supabase non è configurato: mancano le variabili nel file <code>.env</code>.</p>`;
    return;
  }

  if (!state.session) {
    box.innerHTML = `<p class="area-muted">Non hai effettuato l’accesso.</p>`;
    return;
  }

  const name = state.profile?.display_name || state.session.user.email;
  const role = state.profile?.role === 'admin' ? 'Amministratore' : 'Studente';
  box.innerHTML = `
    <div class="area-user">
      <span class="area-user__name">${esc(name)}</span>
      <span class="area-user__role">${role}</span>
      <button type="button" class="btn btn--ghost btn--small" id="logout-btn">Esci</button>
    </div>
  `;
  box.querySelector('#logout-btn')?.addEventListener('click', async () => {
    await signOut();
    state.session = null;
    state.profile = null;
    state.view = 'accedi';
    render();
  });
}

function renderTabs() {
  const tabs = document.querySelector('#area-tabs');
  if (!tabs) return;

  const items = [];
  if (!state.session) items.push(['accedi', 'Accedi']);
  else items.push(['carica', 'Carica modello']);
  items.push(['cartellone', 'Cartellone']);
  if (state.profile?.role === 'admin') items.push(['modera', 'Modera']);

  tabs.hidden = false;
  tabs.innerHTML = items
    .map(
      ([id, label]) =>
        `<button type="button" class="area-tab${state.view === id ? ' is-active' : ''}" data-view="${id}">${label}</button>`
    )
    .join('');

  tabs.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => {
      state.view = button.dataset.view;
      render();
    });
  });
}

function stopTimers() {
  clearInterval(state.boardTimer);
  clearInterval(state.commentsTimer);
  state.boardTimer = null;
  state.commentsTimer = null;
}

function render() {
  stopTimers();
  renderAccount();
  renderTabs();

  const view = document.querySelector('#area-view');
  if (!view) return;

  if (!state.session && state.view === 'carica') state.view = 'accedi';
  if (state.profile?.role !== 'admin' && state.view === 'modera') state.view = 'cartellone';

  if (state.view === 'accedi') {
    view.innerHTML = authView();
    bindAuth(view);
  } else if (state.view === 'carica') {
    view.innerHTML = uploadView();
    bindUpload(view);
    loadMyModels();
  } else if (state.view === 'modera') {
    view.innerHTML = adminView();
    loadPending();
  } else {
    view.innerHTML = boardView();
    mountBoard(view);
  }
}

/* ------------------------------------------------------------------ */
/* auth                                                                */
/* ------------------------------------------------------------------ */

function bindAuth(root) {
  const form = root.querySelector('#auth-form');
  const nameRow = root.querySelector('#name-row');
  const message = root.querySelector('#area-msg');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const mode = event.submitter?.dataset.mode || 'login';
    const data = new FormData(form);

    if (mode === 'register') {
      nameRow.hidden = false;
      if (!data.get('display_name')?.trim()) {
        nameRow.querySelector('input').focus();
        return;
      }
    }

    message.textContent = mode === 'register' ? 'Creazione account…' : 'Accesso…';

    try {
      if (mode === 'register') {
        const session = await signUp(data.get('email'), data.get('password'), data.get('display_name').trim());
        if (!session) {
          message.textContent = 'Account creato. Controlla la mail per confermare, poi accedi.';
          return;
        }
      } else {
        await signIn(data.get('email'), data.get('password'));
      }
      await refreshSession();
      state.view = state.profile?.role === 'admin' ? 'modera' : 'carica';
      render();
    } catch (error) {
      message.textContent = error.message || 'Accesso non riuscito.';
    }
  });

  root.querySelector('[data-mode="register"]')?.addEventListener('click', () => {
    nameRow.hidden = false;
  });
}

async function refreshSession() {
  state.session = await getSession();
  state.profile = state.session ? await ensureProfile(state.session.user) : null;
}

/* ------------------------------------------------------------------ */
/* caricamento modelli                                                 */
/* ------------------------------------------------------------------ */

function bindUpload(root) {
  root.querySelector('#upload-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const message = root.querySelector('#area-msg');
    const button = form.querySelector('button[type="submit"]');
    const data = new FormData(form);

    const file = data.get('file');
    const cover = data.get('cover');

    message.textContent = 'Verifica della proposta…';
    button.disabled = true;

    try {
      const moderation = await moderateSubmission({
        title: String(data.get('title') || ''),
        description: String(data.get('description') || ''),
        license: String(data.get('license') || ''),
        sourceUrl: String(data.get('source_url') || ''),
        file,
        cover: cover && cover.size ? cover : null
      });

      const userId = state.session.user.id;
      const filePath = await uploadFile('models', file, userId);
      const coverPath = cover && cover.size ? await uploadFile('media', cover, userId) : null;

      await createModel({
        title: String(data.get('title')).trim(),
        description: String(data.get('description')).trim(),
        category: data.get('category'),
        format: String(data.get('format') || '').trim() || null,
        sugar: data.get('sugar') ? Number(data.get('sugar')) : null,
        unit: data.get('unit'),
        license: data.get('license'),
        source_url: String(data.get('source_url') || '').trim() || null,
        file_path: filePath,
        cover_path: coverPath,
        status: moderation.approved ? 'pending' : 'auto_rejected',
        auto_check: moderation,
        author_id: userId
      });

      form.reset();
      message.textContent = moderation.approved
        ? 'Proposta inviata: ora attende l’approvazione dell’admin.'
        : `Proposta bloccata dalla verifica automatica: ${moderation.notes.join(' ')}`;

      if (moderation.source === 'regole') {
        message.textContent += ' (controllo a regole: l’endpoint AI non è configurato)';
      }

      loadMyModels();
    } catch (error) {
      message.textContent = error.message || 'Invio non riuscito.';
    } finally {
      button.disabled = false;
    }
  });
}

function modelCard(row, admin = false) {
  const cover = row.cover_path ? publicFileUrl(row.cover_path) : '';
  const author = row.profiles?.display_name || 'studente';
  const notes = row.auto_check?.notes ?? [];

  return `
    <article class="proposal" data-id="${row.id}">
      ${cover ? `<img class="proposal__cover" src="${esc(cover)}" alt="" />` : '<div class="proposal__cover proposal__cover--empty">3D</div>'}
      <div class="proposal__body">
        <div class="proposal__top">
          <h4>${esc(row.title)}</h4>
          <span class="proposal__status is-${row.status}">${STATUS_LABEL[row.status] ?? row.status}</span>
        </div>
        <p>${esc(row.description)}</p>
        <p class="proposal__meta">
          ${esc(author)} · ${esc(row.license || 'licenza non indicata')}
          ${row.source_url ? ` · <a href="${esc(row.source_url)}" target="_blank" rel="noopener">fonte</a>` : ''}
        </p>
        ${notes.length ? `<p class="proposal__notes">${esc(notes.join(' '))}</p>` : ''}
        ${
          admin
            ? `<div class="proposal__actions">
                 <input type="text" placeholder="Nota per l’autore (opzionale)" maxlength="200" />
                 <button type="button" class="btn btn--primary btn--small" data-approve>Approva</button>
                 <button type="button" class="btn btn--ghost btn--small" data-reject>Rifiuta</button>
               </div>`
            : ''
        }
      </div>
    </article>
  `;
}

async function loadMyModels() {
  const box = document.querySelector('#my-models');
  if (!box || !state.session) return;
  try {
    const rows = await fetchMyModels(state.session.user.id);
    box.innerHTML = rows.length
      ? rows.map((row) => modelCard(row)).join('')
      : '<p class="area-muted">Non hai ancora proposto modelli.</p>';
  } catch (error) {
    box.innerHTML = `<p class="area-msg">${esc(error.message)}</p>`;
  }
}

async function loadPending() {
  const box = document.querySelector('#pending-models');
  if (!box) return;
  try {
    const rows = await fetchPendingModels();
    box.innerHTML = rows.length
      ? rows.map((row) => modelCard(row, true)).join('')
      : '<p class="area-muted">Nessuna proposta in attesa.</p>';

    box.querySelectorAll('.proposal').forEach((article) => {
      const id = article.dataset.id;
      const readNote = () => article.querySelector('input')?.value?.trim() || '';

      article.querySelector('[data-approve]')?.addEventListener('click', async () => {
        await reviewModel(id, 'published', readNote(), state.profile.id);
        await loadPending();
        await state.onPublished?.();
      });

      article.querySelector('[data-reject]')?.addEventListener('click', async () => {
        await reviewModel(id, 'rejected', readNote() || 'Non conforme alle linee guida.', state.profile.id);
        await loadPending();
      });
    });
  } catch (error) {
    box.innerHTML = `<p class="area-msg">${esc(error.message)}</p>`;
  }
}

/* ------------------------------------------------------------------ */
/* cartellone                                                          */
/* ------------------------------------------------------------------ */

let boardMountToken = 0;

async function mountBoard(root) {
  const token = ++boardMountToken;
  board.canvas = root.querySelector('#board-canvas');
  board.ctx = board.canvas.getContext('2d');
  board.data = { strokes: [], images: [] };
  board.images.clear();
  board.dirty = false;

  const status = root.querySelector('#board-status');
  const message = root.querySelector('#comment-msg');

  try {
    state.board = await getBoard();
    if (state.board?.data) {
      board.data = {
        strokes: Array.isArray(state.board.data.strokes) ? state.board.data.strokes : [],
        images: Array.isArray(state.board.data.images) ? state.board.data.images : []
      };
    }
  } catch (error) {
    if (message) message.textContent = error.message;
  }

  if (token !== boardMountToken || !root.isConnected || root.querySelector('#board-canvas') !== board.canvas) return;

  boardRedraw();

  if (!state.session) {
    status.textContent = 'Accedi per modificare il cartellone';
  }

  board.canvas.addEventListener('pointerdown', boardPointerDown);
  board.canvas.addEventListener('pointermove', boardPointerMove);
  board.canvas.addEventListener('pointerup', boardPointerUp);
  board.canvas.addEventListener('pointercancel', boardPointerUp);

  root.querySelectorAll('.board__swatch').forEach((swatch) => {
    swatch.addEventListener('click', () => {
      board.tool.color = swatch.dataset.color;
      board.tool.erase = false;
      root.querySelectorAll('.board__swatch').forEach((other) => other.classList.toggle('is-active', other === swatch));
      root.querySelector('#board-eraser').classList.remove('is-active');
    });
  });

  root.querySelector('#board-width').addEventListener('input', (event) => {
    board.tool.width = Number(event.target.value);
  });

  root.querySelector('#board-eraser').addEventListener('click', (event) => {
    board.tool.erase = !board.tool.erase;
    event.currentTarget.classList.toggle('is-active', board.tool.erase);
  });

  root.querySelector('#board-undo').addEventListener('click', () => {
    if (!state.session) return;
    if (board.data.images.length && board.data.strokes.length === 0) board.data.images.pop();
    else board.data.strokes.pop();
    boardDirty();
    boardRedraw();
  });

  root.querySelector('#board-clear').addEventListener('click', () => {
    if (!state.session) return;
    if (!confirm('Svuotare tutto il cartellone?')) return;
    board.data = { strokes: [], images: [] };
    boardDirty();
    boardRedraw();
  });

  root.querySelector('#board-photo').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file || !state.session) return;
    try {
      status.textContent = 'Carico la foto…';
      const path = await uploadFile('media', file, state.session.user.id);
      const item = { u: publicFileUrl(path), x: 320, y: 160, w: 460, h: 0 };
      board.data.images.push(item);
      boardDirty();
      boardRedraw();
      status.textContent = 'Foto aggiunta, ricordati di salvare';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      event.target.value = '';
    }
  });

  root.querySelector('#board-save').addEventListener('click', async () => {
    if (!state.session || !state.board) return;
    try {
      status.textContent = 'Salvo…';
      await saveBoard(state.board.id, board.data, state.session.user.id);
      board.dirty = false;
      status.textContent = 'Salvato';
    } catch (error) {
      status.textContent = error.message;
    }
  });

  bindCommentForm(root);
  loadComments(root);

  state.commentsTimer = setInterval(() => loadComments(root), 8000);
}

async function loadComments(root) {
  const box = root.querySelector('#board-comments');
  if (!box || !state.board) return;
  try {
    const rows = await listComments(state.board.id);
    box.innerHTML = rows.length
      ? rows
          .map(
            (row) => `
              <div class="comment">
                <div class="comment__head">
                  <strong>${esc(row.profiles?.display_name || 'studente')}</strong>
                  <time>${new Date(row.created_at).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}</time>
                </div>
                <p>${esc(row.body)}</p>
              </div>
            `
          )
          .join('')
      : '<p class="area-muted">Nessun commento: scrivi il primo.</p>';
  } catch (error) {
    box.innerHTML = `<p class="area-msg">${esc(error.message)}</p>`;
  }
}

function bindCommentForm(root) {
  root.querySelector('#comment-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = root.querySelector('#comment-msg');
    const body = new FormData(event.target).get('body');

    if (!state.session) {
      message.textContent = 'Accedi per commentare.';
      return;
    }
    if (!state.profile) {
      message.textContent = 'Profilo non disponibile: ricarica la pagina e riprova.';
      return;
    }

    try {
      await addComment(state.board.id, state.profile.id, String(body).trim());
      event.target.reset();
      message.textContent = '';
      loadComments(root);
    } catch (error) {
      message.textContent = error.message || 'Commento non inviato.';
    }
  });
}

/* ------------------------------------------------------------------ */
/* apertura                                                            */
/* ------------------------------------------------------------------ */

export async function initArea({ onPublished } = {}) {
  state.onPublished = onPublished ?? null;

  const dialog = areaDialog();
  if (!dialog) return;

  if (isConfigured) {
    try {
      await refreshSession();
    } catch (error) {
      console.warn('Sessione non disponibile:', error);
    }

    onAuthChange(async () => {
      await refreshSession();
      if (dialog.open) render();
    });
  }

  document.querySelectorAll('[data-open-area]').forEach((button) => {
    button.addEventListener('click', () => {
      state.view = state.session ? (state.profile?.role === 'admin' ? 'modera' : 'carica') : 'accedi';
      render();
      dialog.showModal();
      document.body.classList.add('dialog-open');
    });
  });

  dialog.querySelector('[data-area-close]')?.addEventListener('click', () => {
    dialog.close();
    stopTimers();
    document.body.classList.remove('dialog-open');
  });

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      dialog.close();
      stopTimers();
      document.body.classList.remove('dialog-open');
    }
  });

  dialog.addEventListener('close', () => {
    stopTimers();
    document.body.classList.remove('dialog-open');
  });

  render();
}

export async function loadPublishedProducts() {
  if (!isConfigured) return [];
  try {
    const rows = await fetchPublishedModels();
    return rows.map((row) => ({
      id: row.slug || `user-${row.id}`,
      slug: row.slug || null,
      name: row.title,
      category: row.category,
      categoryLabel: row.category === 'bibite' ? 'Bevanda' : 'Snack',
      format: row.format || 'Confezione',
      unit: row.unit || 'g',
      file: publicFileUrl(row.file_path),
      credit: `Caricato da ${row.profiles?.display_name || 'uno studente'} · ${row.license || 'licenza non indicata'}`,
      sugar: Number(row.sugar ?? 0),
      sugarPer100: 0,
      kcal: 0,
      fat: 0,
      salt: 0,
      note: row.description,
      cover: row.cover_path ? publicFileUrl(row.cover_path) : '',
      theme: { base: '#2f6d5a', accent: '#eaf3ec', ink: '#ffffff', waveInk: '#1d4a3c' }
    }));
  } catch (error) {
    console.warn('Modelli pubblicati non caricati:', error);
    return [];
  }
}
