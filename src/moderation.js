/**
 * Verifica automatica delle proposte, prima dell'approvazione dell'admin.
 *
 * 1. Se VITE_MODERATION_URL è configurato, la proposta viene inviata a un
 *    endpoint server-side che usa un modello AI e risponde { approved, notes }.
 *    La chiave del modello resta sul server: mai nel browser.
 * 2. Se l'endpoint non c'è (o non risponde), valgono le regole locali qui sotto.
 */

const BANNED = [
  'vaffanculo',
  'cazzo',
  'merda',
  'stronzo',
  'puttana',
  'troia',
  'porn',
  'xxx',
  'free money',
  'casino online'
];

const MIN_DESCRIPTION = 40;
const MAX_DESCRIPTION = 800;
const MAX_MODEL_BYTES = 25 * 1024 * 1024;
const MAX_COVER_BYTES = 8 * 1024 * 1024;

function localCheck({ title, description, license, sourceUrl, file, cover }) {
  const notes = [];
  const text = `${title} ${description}`.toLowerCase();

  if (!title || title.trim().length < 3) notes.push('Il titolo deve avere almeno 3 caratteri.');
  if (title && title.trim().length > 80) notes.push('Il titolo supera gli 80 caratteri.');
  if (!description || description.trim().length < MIN_DESCRIPTION) {
    notes.push(`La descrizione deve avere almeno ${MIN_DESCRIPTION} caratteri.`);
  }
  if (description && description.length > MAX_DESCRIPTION) {
    notes.push(`La descrizione supera i ${MAX_DESCRIPTION} caratteri.`);
  }
  if (BANNED.some((word) => text.includes(word))) {
    notes.push('Il testo contiene parole non adatte a un sito scolastico.');
  }
  if (!license) notes.push('Indica la licenza del modello 3D.');
  if (!file) notes.push('Manca il file .glb.');
  else if (!/\.glb$/i.test(file.name)) notes.push('Il modello deve essere un file .glb.');
  else if (file.size > MAX_MODEL_BYTES) notes.push('Il modello supera i 25 MB.');
  if (cover && !/^image\//.test(cover.type)) notes.push('La copertina deve essere un’immagine.');
  if (cover && cover.size > MAX_COVER_BYTES) notes.push('La copertina supera gli 8 MB.');
  if (sourceUrl && !/^https?:\/\//i.test(sourceUrl)) notes.push('Il link alla fonte non è valido.');

  return notes;
}

async function aiCheck(payload) {
  const endpoint = import.meta.env.VITE_MODERATION_URL;
  if (!endpoint) return null;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (typeof data?.approved !== 'boolean') return null;
    return {
      approved: data.approved,
      notes: Array.isArray(data.notes) ? data.notes.map(String) : []
    };
  } catch {
    return null;
  }
}

export async function moderateSubmission(payload) {
  const localNotes = localCheck(payload);
  const ai = await aiCheck({
    title: payload.title,
    description: payload.description,
    license: payload.license,
    sourceUrl: payload.sourceUrl
  });

  const approved = ai ? ai.approved && localNotes.length === 0 : localNotes.length === 0;

  return {
    approved,
    source: ai ? 'ai' : 'regole',
    notes: [...localNotes, ...(ai?.notes ?? [])],
    checked_at: new Date().toISOString()
  };
}
