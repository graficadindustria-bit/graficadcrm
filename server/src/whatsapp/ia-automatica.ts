import type { WASocket } from '@whiskeysockets/baileys';
import { env } from '../config/env.js';
import { supabase } from '../supabase/client.js';
import { personaRespondioDesde } from './atencion-humana.js';
import { marcarEnviadoPorCRM } from './mensajes-enviados-por-crm.js';
import { pedirRespuestaIA } from './ia-respuesta.js';

// Temas delicados: la IA NO responde sola; queda para una persona.
const TEMAS_DELICADOS =
  /reclam|queja|molest|estaf|devol|reembols|garant[ií]a|descuent|rebaj|factur|urgent|hablar con|una persona|humano|asesor|encargad|dueñ|gerente/i;

const COOLDOWN_MS = 20_000;
const ultimaRespuesta = new Map<string, number>();

const soloDigitos = (t: string) => t.split('@')[0].replace(/\D/g, '');

// En un chat ya en curso (alguien de GRAFICAD o el bot respondió hace menos de
// 30 min) la IA tiene prioridad sobre las reglas fijas, porque lee la conversación
// y no repite lo que el cliente ya dijo. Solo aplica a los números de prueba.
const CHAT_EN_CURSO_MS = 30 * 60 * 1000;
export function esNumeroDePrueba(telefono: string): boolean {
  return env.iaAutoTelefonos.includes(soloDigitos(telefono));
}

export async function iaTomaElChat(conversacionId: string, telefono: string): Promise<boolean> {
  if (!esNumeroDePrueba(telefono)) return false;
  const desde = new Date(Date.now() - CHAT_EN_CURSO_MS).toISOString();
  const { data } = await supabase
    .from('mensajes')
    .select('id')
    .eq('conversacion_id', conversacionId)
    .eq('remitente', 'agente')
    .gt('creado_en', desde)
    .limit(1);
  return !!data && data.length > 0;
}

// La IA responde sola ÚNICAMENTE a los números de prueba de IA_AUTO_TELEFONOS.
// Sin esa lista, esta función no hace nada.
// Deja una nota interna (solo la ve el equipo) con el motivo por el que la IA
// no respondió. Solo se usa en números de prueba.
async function anotarMotivo(empresaId: string, telefono: string, motivo: string): Promise<void> {
  try {
    const { data } = await supabase
      .from('contactos')
      .select('id')
      .eq('empresa_id', empresaId)
      .eq('telefono', soloDigitos(telefono))
      .limit(1);
    const contactoId = data?.[0]?.id;
    if (!contactoId) return;
    await (supabase.from('notas') as any).insert({ contacto_id: contactoId, texto: `🤖 IA: ${motivo}` });
  } catch {
    /* la nota es solo para diagnóstico */
  }
}

export async function iaResponderSola(
  sock: WASocket,
  empresaId: string,
  conversacionId: string,
  telefono: string,
  textoCliente: string,
): Promise<'ok' | 'fallo'> {
  const numero = soloDigitos(telefono);
  if (!env.iaAutoTelefonos.includes(numero)) return 'ok';
  if (TEMAS_DELICADOS.test(textoCliente)) {
    await anotarMotivo(empresaId, telefono, `no respondió (tema delicado) a: "${textoCliente.slice(0, 60)}"`);
    return 'ok';
  }

  const ahora = Date.now();
  if (ahora - (ultimaRespuesta.get(conversacionId) ?? 0) < COOLDOWN_MS) {
    await anotarMotivo(empresaId, telefono, `no respondió (llegó muy seguido) a: "${textoCliente.slice(0, 60)}"`);
    return 'ok';
  }
  ultimaRespuesta.set(conversacionId, ahora);

  const r = await pedirRespuestaIA(conversacionId, true);
  if (!r.texto) {
    console.log(`[IA] Sin respuesta automática para ${numero}: ${r.error}`);
    await anotarMotivo(empresaId, telefono, `Gemini no respondió (${r.error ?? 'sin texto'}) a: "${textoCliente.slice(0, 60)}"`);
    return 'fallo'; // sin crédito o error: el bot usa las respuestas guardadas
  }
  if (/\[REVISAR\]/i.test(r.texto)) {
    console.log(`[IA] Se calló (REVISAR) para ${numero}: "${textoCliente.slice(0, 60)}"`);
    await anotarMotivo(empresaId, telefono, `se calló por prudencia (no está segura) ante: "${textoCliente.slice(0, 60)}"`);
    return 'ok';
  }

  // Si mientras la IA pensaba una persona contestó, no se pisa.
  // (En números de prueba no se aplica esta pausa, para poder probar seguido.)
  if (!esNumeroDePrueba(telefono) && (await personaRespondioDesde(conversacionId))) return 'ok';

  const jid = telefono.includes('@') ? telefono : `${telefono}@s.whatsapp.net`;
  try {
    const resultado = await sock.sendMessage(jid, { text: r.texto });
    if (resultado?.key?.id) marcarEnviadoPorCRM(resultado.key.id);
    await supabase.from('mensajes').insert({
      conversacion_id: conversacionId,
      remitente: 'agente',
      agente_id: null,
      tipo: 'texto',
      contenido: r.texto,
      whatsapp_id: resultado?.key?.id || null,
    });
  } catch (err) {
    console.error('[IA] No se pudo enviar la respuesta automática:', (err as Error).message);
  }
  return 'ok';
}
