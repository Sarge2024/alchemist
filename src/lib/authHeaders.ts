import { auth } from './firebase';
import { supabase } from './supabase';

/**
 * Token do usuário logado: sessão Supabase (principal) ou Firebase (legado).
 * Retorna undefined se ninguém estiver logado.
 */
export const getAuthToken = async (): Promise<string | undefined> => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) return session.access_token;
  } catch (err) {
    console.warn('Erro ao obter token do Supabase:', err);
  }

  try {
    return await auth.currentUser?.getIdToken();
  } catch (err) {
    console.warn('Erro ao obter token do Firebase:', err);
    return undefined;
  }
};

/**
 * Cabeçalhos para chamadas autenticadas ao backend (`Authorization: Bearer`).
 * Use `{ json: false }` em uploads com FormData, para o navegador definir o
 * Content-Type multipart com o boundary.
 */
export const getAuthHeaders = async (
  options: { json?: boolean } = {}
): Promise<Record<string, string>> => {
  const headers: Record<string, string> = {};
  if (options.json !== false) headers['Content-Type'] = 'application/json';

  const token = await getAuthToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
};
