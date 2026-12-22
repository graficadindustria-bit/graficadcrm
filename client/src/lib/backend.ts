import { supabase } from './supabaseClient';

const backendUrl = import.meta.env.VITE_BACKEND_URL;

// `fetch` al backend con el token de la sesión actual en el header
// Authorization, para que el backend pueda validar quién llama (ver
// server/src/middleware/autenticacion.ts). Sin token, el backend rechaza.
export async function fetchBackend(path: string, opciones: Omit<RequestInit, 'headers'> = {}): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession();
  return fetch(`${backendUrl}${path}`, {
    ...opciones,
    headers: {
      ...(opciones.body ? { 'Content-Type': 'application/json' } : {}),
      ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
    },
  });
}

// Igual, para los endpoints que reciben y devuelven JSON.
export async function llamarBackend(
  path: string,
  body: unknown,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'POST',
): Promise<{ data: any; ok: boolean; error?: string }> {
  const resp = await fetchBackend(path, { method, ...(method === 'GET' ? {} : { body: JSON.stringify(body) }) });
  const data = await resp.json();
  return { data, ok: resp.ok, error: data.error };
}
