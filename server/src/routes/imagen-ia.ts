import express, { Router, type Response } from 'express';
import { env } from '../config/env.js';
import { ErrorIA, mejorarConChatGPT, revisarConClaude } from '../graficad/imagen-ia.js';
import { requiereSesion } from '../middleware/autenticacion.js';
import { supabase } from '../supabase/client.js';

// Se monta ANTES del express.json() general: las imágenes pasan su límite de
// 100 KB. Primero se valida la sesión y recién después se lee el cuerpo.
export const imagenIaRouter = Router();
const cuerpo = express.json({ limit: '15mb' });

const esImagen = (x: unknown): x is string => typeof x === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(x);

// Tope de imágenes por día y empresa, para que un error no gaste el saldo.
// Vive en memoria: vuelve a cero si el CRM se reinicia.
const usos = new Map<string, number>();
function gastarUso(empresa: string) {
  const hoy = new Date().toISOString().slice(0, 10);
  for (const k of usos.keys()) if (!k.startsWith(hoy)) usos.delete(k);
  const clave = `${hoy}|${empresa}`, n = usos.get(clave) ?? 0;
  if (n >= env.iaImagenesPorDia) throw new ErrorIA(`Ya se usaron las ${env.iaImagenesPorDia} mejoras con IA de hoy.`, 429);
  usos.set(clave, n + 1);
}

// Las guarda el Cotizador junto con las tarifas (reglasImagen).
async function correccionesDe(empresa: string): Promise<string[]> {
  const { data } = await supabase.from('graficad_tarifas').select('datos').eq('empresa_id', empresa).maybeSingle();
  const reglas = data?.datos.reglasImagen;
  return Array.isArray(reglas) ? reglas.filter((r) => typeof r === 'string').slice(-40) : [];
}

function responderError(res: Response, e: unknown) {
  if (e instanceof ErrorIA) return res.status(e.status).json({ error: e.message });
  console.error('Imagen con IA:', e);
  return res.status(500).json({ error: 'No se pudo trabajar la imagen.' });
}

imagenIaRouter.get('/ia/imagen/estado', requiereSesion, (_req, res) => {
  res.json({ chatgpt: !!env.openaiApiKey, claude: !!env.anthropicApiKey });
});

imagenIaRouter.post('/ia/imagen/mejorar', requiereSesion, cuerpo, async (req, res) => {
  const { imagen, ancho, alto, nota } = req.body ?? {};
  if (!esImagen(imagen) || !(ancho > 0) || !(alto > 0)) return res.status(400).json({ error: 'Falta la imagen' });
  try {
    const empresa = req.usuarioAutenticado!.empresa_id;
    if (env.openaiApiKey) gastarUso(empresa);
    res.json({ imagen: await mejorarConChatGPT(imagen, ancho, alto, String(nota ?? '').slice(0, 300), await correccionesDe(empresa)) });
  } catch (e) { responderError(res, e); }
});

imagenIaRouter.post('/ia/imagen/revisar', requiereSesion, cuerpo, async (req, res) => {
  const { original, mejorada } = req.body ?? {};
  if (!esImagen(original) || !esImagen(mejorada)) return res.status(400).json({ error: 'Faltan las imágenes' });
  try {
    res.json(await revisarConClaude(original, mejorada, await correccionesDe(req.usuarioAutenticado!.empresa_id)));
  } catch (e) { responderError(res, e); }
});
