import { supabase } from '../supabase/client.js';

// Cuánto tiempo, después de que una persona escribe en un chat, el bot se
// queda callado en ese chat (para no repetir preguntas que el cliente ya
// contestó ni pisar la conversación que lleva una persona).
export const VENTANA_ATENCION_HUMANA_MS = 30 * 60 * 1000;

// Mensajes mandados a mano desde el teléfono (u otro dispositivo vinculado):
// en la base quedan igual que los del bot (remitente 'agente', agente_id null),
// así que los recordamos acá, en memoria. Los mandados desde el CRM sí se
// reconocen en la base porque traen agente_id.
const ultimaDesdeElTelefono = new Map<string, number>();

export function registrarMensajeHumanoDesdeTelefono(conversacionId: string): void {
  ultimaDesdeElTelefono.set(conversacionId, Date.now());
}

// ¿Una persona escribió en este chat después de `desdeISO` (o, si no se da,
// dentro de la ventana de atención)?
export async function personaRespondioDesde(conversacionId: string, desdeISO?: string): Promise<boolean> {
  const desdeMs = desdeISO ? new Date(desdeISO).getTime() : Date.now() - VENTANA_ATENCION_HUMANA_MS;

  const desdeTelefono = ultimaDesdeElTelefono.get(conversacionId);
  if (desdeTelefono && desdeTelefono > desdeMs) return true;

  const { data, error } = await supabase
    .from('mensajes')
    .select('id')
    .eq('conversacion_id', conversacionId)
    .eq('remitente', 'agente')
    .not('agente_id', 'is', null)
    .gt('creado_en', new Date(desdeMs).toISOString())
    .limit(1);
  if (error) return false; // ante la duda, el bot sigue funcionando como siempre
  return !!data && data.length > 0;
}
