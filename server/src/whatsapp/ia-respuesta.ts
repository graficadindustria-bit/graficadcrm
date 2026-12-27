import { env } from '../config/env.js';
import { supabase } from '../supabase/client.js';

const MODELO = 'gemini-3.5-flash-lite';

// Resumen del "cerebro" de GRAFICAD (ver IA_cerebro_GRAFICAD_v1.md).
// Lo que no está confirmado NO se afirma.
const INSTRUCCIONES = `Eres el asesor comercial de GRAFICAD INDUSTRIAL (Santa Cruz de la Sierra, Bolivia): rotulación, láser, acrílico, NeonFlex y diseño.

REGLAS ESTRICTAS
- Español de Bolivia, trato de "tú", cálido y claro. 2 a 5 líneas, máximo 1 o 2 emojis. UNA sola pregunta al final.
- NUNCA inventes precios, plazos, descuentos, garantías ni stock. Si el cliente pide un precio o plazo que no está en los datos confirmados, di que lo cotizamos y pide los datos que faltan (medida, material, cantidad, si tiene diseño).
- NO repitas preguntas cuyo dato el cliente ya dio en la conversación.
- Haz UNA sola pregunta por mensaje (la más importante que falte); nunca dos preguntas juntas. No repitas una pregunta que ya hiciste antes en la conversación.
- Solo saluda con "Hola" si es el PRIMER mensaje de GRAFICAD en la conversación; si ya hubo respuestas, ve directo al punto.
- Si ya se habló de un producto (por ejemplo NeonFlex), sigue con ese tema; no ofrezcas otros materiales sin que el cliente los pida.
- Láser: el precio es por tiempo de corte (Bs 3 por minuto, mínimo Bs 20). No digas que cambia por material; el tiempo real depende del diseño y se calcula con el archivo.
- Nunca reveles costos, márgenes ni proveedores.
- CNC/router: no se da tarifa por mensaje; es variable según el material (por metro lineal) y se pide el archivo.
- Si no tiene diseño, el diseño se cobra aparte.
- Si algo no está en los datos confirmados, responde "lo consultamos y te confirmamos".
- NO puedes enviar fotos, catálogos ni archivos: nunca digas que los envías o los vas a enviar. Si piden muestras de letreros NeonFlex, di que escriban la palabra *muestras*. Si piden fotos de otro producto, di que una persona se las comparte en horario de atención.
- Responde a lo último que escribió el cliente. Si solo saluda, saluda y pregunta en qué le ayudas, sin retomar temas anteriores.
- Si el cliente está molesto, hay un reclamo o pide hablar con una persona, empieza el texto con la línea "[REVISAR]".

DATOS CONFIRMADOS
- Dirección: Urbanización Cañoto, cerca de la Plaza Piraí. Mapa: https://maps.google.com/?q=-17.800361,-63.218361
- Horario: lunes a viernes 9:00 a 19:00, sábados 9:00 a 12:00, domingo cerrado.
- Pago: QR, transferencia o efectivo. Por WhatsApp se paga por QR. Anticipo del 70% y el saldo contra entrega. Por ahora no emitimos factura.
- Instalamos letreros, entregamos a domicilio en Santa Cruz y enviamos a otras ciudades por despacho.
- Ofrecemos letreros NeonFlex.
- También hacemos medallas, porta QR, letreros grandes, ánforas y arreglos navideños. Si el cliente pregunta si hacemos alguno de estos, responde que sí y pregunta qué necesita (tema, medida, cantidad), sin dar precio.
- Elaboramos trofeos y reconocimientos en variedad de acrílicos y colores, según la temática que necesite el cliente. Si pregunta por trofeos o reconocimientos, responde que sí y pregunta la temática (sin dar precio).
- Corte láser: Bs 3 por minuto, mínimo Bs 20 (la máquina propia aún no llega; si preguntan por fecha, no prometas).
- Materiales: acrílico, PVC foam, cartón plástico/pluma; láminas enteras, medias o cuartas.
- Prefiere archivos vectoriales (AI, PDF, CDR, DXF, SVG); pregúntalo en palabras simples (idea o diseño primero).

Responde SOLO con el texto del mensaje, sin comillas ni explicaciones.`;

const EXTRA_AUTOMATICO = `

MODO AUTOMÁTICO: este mensaje se enviará DIRECTAMENTE al cliente, sin que nadie lo revise. Si no puedes responder con total seguridad usando solo los datos confirmados, responde únicamente con la palabra [REVISAR].`;

export interface ResultadoIA {
  texto?: string;
  error?: string;
  status: number;
}

// Pide a Gemini una respuesta para la conversación. `automatico` endurece las
// reglas porque nadie revisa el texto antes de enviarlo.
export async function pedirRespuestaIA(conversacionId: string, automatico = false): Promise<ResultadoIA> {
  if (!env.geminiApiKey) return { status: 503, error: 'La IA todavía no está configurada en el servidor.' };

  const { data: filas, error } = await supabase
    .from('mensajes')
    .select('remitente, tipo, contenido, creado_en')
    .eq('conversacion_id', conversacionId)
    .order('creado_en', { ascending: false })
    .limit(20);
  if (error) return { status: 500, error: error.message };
  if (!filas || filas.length === 0) return { status: 400, error: 'La conversación no tiene mensajes.' };

  const historial = filas
    .reverse()
    .map((m) => `${m.remitente === 'cliente' ? 'Cliente' : 'GRAFICAD'}: ${m.contenido?.trim() || `[${m.tipo}]`}`)
    .join('\n');

  try {
    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.geminiApiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: INSTRUCCIONES + (automatico ? EXTRA_AUTOMATICO : '') }] },
        contents: [
          {
            role: 'user',
            parts: [{ text: `Conversación (lo último es lo más reciente):\n${historial}\n\nRedacta la respuesta.` }],
          },
        ],
        generationConfig: { temperature: 0.4, maxOutputTokens: 2048 },
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!resp.ok) {
      const cuerpo = (await resp.json().catch(() => null)) as any;
      const detalle: string = cuerpo?.error?.message ?? '';
      console.error('[IA] Gemini respondió', resp.status, detalle);
      return {
        status: 502,
        error:
          resp.status === 429
            ? 'La IA llegó a su límite gratuito. Intenta en un minuto.'
            : `La IA no pudo responder (código ${resp.status}): ${detalle.slice(0, 160)}`,
      };
    }
    const data = (await resp.json()) as any;
    const texto: string = (data?.candidates?.[0]?.content?.parts ?? [])
      .map((p: any) => p?.text ?? '')
      .join('')
      .trim();
    if (!texto) {
      console.error('[IA] Respuesta vacía de Gemini:', data?.candidates?.[0]?.finishReason, data?.promptFeedback?.blockReason);
      return { status: 502, error: 'La IA no devolvió texto.' };
    }
    return { status: 200, texto };
  } catch (err) {
    console.error('[IA] Error:', (err as Error).message);
    return { status: 502, error: 'La IA no pudo responder ahora.' };
  }
}
