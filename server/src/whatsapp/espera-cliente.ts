import { supabase } from '../supabase/client.js';
import { obtenerSesion } from './sesiones.js';
import { esLineaSoloRegistro } from './linea-solo-registro.js';
import { marcarEnviadoPorCRM } from './mensajes-enviados-por-crm.js';
import { personaRespondioDesde } from './atencion-humana.js';

// Si un cliente escribe y nadie (persona) le contesta en este tiempo, el CRM
// le manda una sola vez un mensaje de espera, dentro del horario de atención.
const ESPERA_MAXIMA_MS = 5 * 60 * 1000;
// Solo se avisa a chats donde el cliente escribió hace poco: así no se
// despierta a chats viejos que quedaron sin responder.
const MAX_ANTIGUEDAD_MS = 60 * 60 * 1000;
const CADA_MS = 60 * 1000;

const MENSAJE_DE_ESPERA = 'Disculpa la demora 🙏 Estamos revisando tu consulta y te respondemos en unos minutos.';

// Mensajes que no necesitan una respuesta de una persona.
const SOLO_CORTESIA = /^(hola|holi|buenas|buen d[ií]a|buenos d[ií]as|buenas tardes|buenas noches|gracias|muchas gracias|ok|okey|vale|listo|perfecto|si|sí|no)[\s!.¡]*$/i;

// Por cada chat, la fecha del mensaje del cliente por el que ya mandamos la
// espera (para no repetirla).
const esperaYaEnviada = new Map<string, string>();

const INICIO_DEL_PROCESO = Date.now();

let corriendo = false;

// Horario de atención en Bolivia (UTC-4): lunes a viernes 9:00-19:00 y sábados 9:00-12:00.
function dentroDeHorario(ahora = new Date()): boolean {
  const bolivia = new Date(ahora.getTime() - 4 * 3600 * 1000);
  const dia = bolivia.getUTCDay(); // 0 = domingo
  const hora = bolivia.getUTCHours() + bolivia.getUTCMinutes() / 60;
  if (dia >= 1 && dia <= 5) return hora >= 9 && hora < 19;
  if (dia === 6) return hora >= 9 && hora < 12;
  return false;
}

async function revisar(): Promise<void> {
  if (!dentroDeHorario()) return;

  const ahora = Date.now();
  const desde = new Date(ahora - MAX_ANTIGUEDAD_MS).toISOString();
  const hasta = new Date(ahora - ESPERA_MAXIMA_MS).toISOString();

  const { data: mensajes, error } = await supabase
    .from('mensajes')
    .select('conversacion_id, contenido, creado_en')
    .eq('remitente', 'cliente')
    .gte('creado_en', desde)
    .order('creado_en', { ascending: false })
    .limit(500);
  if (error || !mensajes?.length) return;

  // El último mensaje del cliente en cada chat.
  const ultimoPorChat = new Map<string, { contenido: string | null; creado_en: string }>();
  for (const m of mensajes) {
    if (!ultimoPorChat.has(m.conversacion_id)) ultimoPorChat.set(m.conversacion_id, m);
  }

  for (const [conversacionId, ultimo] of ultimoPorChat) {
    if (ultimo.creado_en > hasta) continue; // todavía no pasaron 5 minutos
    // Mensajes de antes de que arrancara el servidor: no sabemos si una persona
    // ya los contestó desde el teléfono (eso solo se recuerda en memoria), así
    // que no se les manda espera.
    if (new Date(ultimo.creado_en).getTime() < INICIO_DEL_PROCESO) continue;
    if (esperaYaEnviada.get(conversacionId) === ultimo.creado_en) continue;
    if ((ultimo.contenido || '').trim() && SOLO_CORTESIA.test((ultimo.contenido || '').trim())) continue;
    if (await personaRespondioDesde(conversacionId, ultimo.creado_en)) continue;

    const { data: conversacion } = await supabase
      .from('conversaciones')
      .select('linea_id, contacto_telefono, estado')
      .eq('id', conversacionId)
      .maybeSingle();
    if (!conversacion || conversacion.estado !== 'abierto') continue;

    const sesion = obtenerSesion(conversacion.linea_id);
    if (!sesion || sesion.estado !== 'activo') continue;
    if (await esLineaSoloRegistro(conversacion.linea_id)) continue;

    // Se marca antes de enviar: si algo falla no se reintenta en bucle.
    esperaYaEnviada.set(conversacionId, ultimo.creado_en);
    try {
      const jid = conversacion.contacto_telefono.includes('@')
        ? conversacion.contacto_telefono
        : `${conversacion.contacto_telefono}@s.whatsapp.net`;
      const resultado = await sesion.sock.sendMessage(jid, { text: MENSAJE_DE_ESPERA });
      if (resultado?.key?.id) marcarEnviadoPorCRM(resultado.key.id);
      await supabase.from('mensajes').insert({
        conversacion_id: conversacionId,
        remitente: 'agente',
        agente_id: null,
        tipo: 'texto',
        contenido: MENSAJE_DE_ESPERA,
        whatsapp_id: resultado?.key?.id || null,
      });
      console.log(`⏳ Mensaje de espera enviado a ${conversacion.contacto_telefono}`);
    } catch (err) {
      console.error('Error enviando el mensaje de espera:', (err as Error).message);
    }
  }
}

// Cada minuto revisa si algún cliente lleva 5 minutos esperando respuesta.
export function iniciarMensajeDeEspera(): void {
  setInterval(async () => {
    if (corriendo) return;
    corriendo = true;
    try {
      await revisar();
    } catch (err) {
      console.error('Error en el mensaje de espera:', (err as Error).message);
    } finally {
      corriendo = false;
    }
  }, CADA_MS);
}
