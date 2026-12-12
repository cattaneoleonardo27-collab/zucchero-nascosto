import { supabase, isConfigured, STORAGE_URL } from './supabase.js';

export { isConfigured, STORAGE_URL };

const need = () => {
  if (!supabase) throw new Error('Supabase non configurato.');
  return supabase;
};

/* ------------------------------------------------------------------ */
/* autenticazione                                                      */
/* ------------------------------------------------------------------ */

export async function getSession() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session ?? null;
}

export function onAuthChange(callback) {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => callback(session));
  return () => data.subscription.unsubscribe();
}

export async function signIn(email, password) {
  const { data, error } = await need().auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

export async function signUp(email, password, displayName) {
  const { data, error } = await need().auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName } }
  });
  if (error) throw error;
  return data.session;
}

export async function signOut() {
  await need().auth.signOut();
}

export async function getProfile(userId) {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, display_name, role')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Se il profilo non esiste (es. account creato senza trigger), lo crea come
 * studente così commenti e proposte non falliscono sulle foreign key.
 */
export async function ensureProfile(user) {
  if (!supabase || !user) return null;
  const existing = await getProfile(user.id);
  if (existing) return existing;

  const displayName =
    (user.user_metadata?.display_name || '').trim() || (user.email || 'studente').split('@')[0];

  const { data, error } = await supabase
    .from('profiles')
    .insert({ id: user.id, email: user.email, display_name: displayName, role: 'student' })
    .select('id, display_name, role')
    .maybeSingle();

  // Se un altro client l'ha già creato (o la policy non lo consente) rileggo.
  if (error) return getProfile(user.id);
  return data ?? getProfile(user.id);
}

/* ------------------------------------------------------------------ */
/* modelli proposti                                                    */
/* ------------------------------------------------------------------ */

const productSelect = '*, profiles:author_id ( display_name )';

export async function fetchPublishedModels() {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('models')
    .select(productSelect)
    .eq('status', 'published')
    .order('published_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function fetchMyModels(userId) {
  const { data, error } = await need()
    .from('models')
    .select(productSelect)
    .eq('author_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function fetchPendingModels() {
  const { data, error } = await need()
    .from('models')
    .select(productSelect)
    .eq('status', 'pending')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function uploadFile(bucket, file, userId) {
  const client = need();
  const extension = (file.name.split('.').pop() || 'bin').toLowerCase();
  const path = `${userId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await client.storage.from(bucket).upload(path, file, {
    cacheControl: '31536000',
    upsert: false,
    contentType: file.type || undefined
  });
  if (error) throw error;
  return `${bucket}/${path}`;
}

export async function createModel(payload) {
  const { data, error } = await need().from('models').insert(payload).select('*').single();
  if (error) throw error;
  return data;
}

export async function reviewModel(id, status, note, adminId) {
  const patch = {
    status,
    review_note: note || null,
    reviewed_by: adminId,
    published_at: status === 'published' ? new Date().toISOString() : null
  };
  const { error } = await need().from('models').update(patch).eq('id', id);
  if (error) throw error;
}

export function publicFileUrl(path) {
  return path ? `${STORAGE_URL}/${path}` : '';
}

/* ------------------------------------------------------------------ */
/* cartellone + commenti                                               */
/* ------------------------------------------------------------------ */

export async function getBoard() {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('boards')
    .select('id, title, data, updated_at')
    .order('updated_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveBoard(id, data, userId) {
  const { error } = await need()
    .from('boards')
    .update({ data, updated_by: userId, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function listComments(boardId) {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('comments')
    .select('id, body, created_at, author_id, profiles:author_id ( display_name )')
    .eq('board_id', boardId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return data ?? [];
}

export async function addComment(boardId, authorId, body) {
  const { error } = await need().from('comments').insert({ board_id: boardId, author_id: authorId, body });
  if (error) throw error;
}
