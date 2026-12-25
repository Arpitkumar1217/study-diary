/**
 * Study Diary — Supabase Client (Browser)
 * Uses your Supabase project URL + client-safe publishable key.
 * All row access is protected by Row Level Security (see supabase/schema.sql).
 *
 * NOTE: Never put a `sb_secret_` / `service_role` key in this file.
 */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://eftucxsmbqwobctnhpod.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VhtX494eaDtGTJtQhmK20Q_apJAIIYt';

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

async function getCurrentUser() {
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user || null;
}

window.StudyDiarySupabase = {
  client: supabase,
  url: SUPABASE_URL,

  async health() {
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/health`, {
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
      });
      return { ok: res.ok, status: res.status };
    } catch {
      return { ok: false, status: 0 };
    }
  },

  async signUp(email, password) {
    return supabase.auth.signUp({ email, password });
  },

  async signIn(email, password) {
    return supabase.auth.signInWithPassword({ email, password });
  },

  async signOut() {
    return supabase.auth.signOut();
  },

  async resetPassword(email) {
    return supabase.auth.resetPasswordForEmail(email);
  },

  async updatePassword(newPassword) {
    return supabase.auth.updateUser({ password: newPassword });
  },

  async getSession() {
    const { data } = await supabase.auth.getSession();
    return data.session || null;
  },

  getUser: getCurrentUser,

  onAuthStateChange(callback) {
    return supabase.auth.onAuthStateChange(callback);
  },

  async loadState() {
    const user = await getCurrentUser();
    if (!user) return { ok: false, error: 'Not signed in', data: null };
    const { data, error } = await supabase
      .from('study_diary_state')
      .select('payload, updated_at')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) return { ok: false, error: error.message, data: null };
    return { ok: true, data: data ? data.payload : null, updatedAt: data ? data.updated_at : null };
  },

  async saveState(payload) {
    const user = await getCurrentUser();
    if (!user) return { ok: false, error: 'Not signed in' };
    const { error } = await supabase.from('study_diary_state').upsert(
      {
        user_id: user.id,
        payload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  },
};
