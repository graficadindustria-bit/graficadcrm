import { env } from '../config/env.js';
import { supabase } from '../supabase/client.js';

// Líneas en modo "solo registrar": el CRM guarda y muestra sus chats, pero no
// manda nada solo (ni bot, ni IA, ni mensaje de espera). Sirve para un número
// personal, donde también escriben familia y amigos. Los números van en el
// secreto LINEAS_SOLO_REGISTRO, no en el código.
export async function esLineaSoloRegistro(lineaId: string): Promise<boolean> {
  if (env.lineasSoloRegistro.length === 0) return false;
  const { data, error } = await supabase.from('lineas_whatsapp').select('numero').eq('id', lineaId).maybeSingle();
  // Ante la duda no se manda nada: es peor contestarle solo a un contacto personal.
  if (error || !data) return true;
  return env.lineasSoloRegistro.includes(String(data.numero ?? '').replace(/\D/g, ''));
}
