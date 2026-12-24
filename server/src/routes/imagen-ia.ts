import express, { Router, type Response } from 'express';
import { env } from '../config/env.js';
import { ErrorIA, analizarConClaude, mejorarConChatGPT, revisarConClaude } from '../graficad/imagen-ia.js';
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

const texto = (x: unknown, max: number) => String(x ?? '').trim().slice(0, max);

imagenIaRouter.post('/ia/imagen/analizar', requiereSesion, cuerpo, async (req, res) => {
  const { imagen } = req.body ?? {};
  const pedido = texto(req.body?.pedido, 300);
  if (!esImagen(imagen) || !pedido) return res.status(400).json({ error: 'Falta la imagen o la observación' });
  try {
    // Se cuenta aparte del tope de ChatGPT, para que una imagen no gaste dos.
    if (env.anthropicApiKey) gastarUso(`${req.usuarioAutenticado!.empresa_id}|analizar`);
    res.json(await analizarConClaude(imagen, pedido));
  } catch (e) { responderError(res, e); }
});

imagenIaRouter.post('/ia/imagen/mejorar', requiereSesion, cuerpo, async (req, res) => {
  const { imagen, ancho, alto } = req.body ?? {};
  const indicaciones = texto(req.body?.indicaciones, 12_000);
  if (!esImagen(imagen) || !(ancho > 0) || !(alto > 0) || !indicaciones) return res.status(400).json({ error: 'Falta la imagen' });
  try {
    if (env.openaiApiKey) gastarUso(req.usuarioAutenticado!.empresa_id);
    res.json({ imagen: await mejorarConChatGPT(imagen, ancho, alto, indicaciones) });
  } catch (e) { responderError(res, e); }
});

imagenIaRouter.post('/ia/imagen/revisar', requiereSesion, cuerpo, async (req, res) => {
  const { original, mejorada } = req.body ?? {};
  if (!esImagen(original) || !esImagen(mejorada)) return res.status(400).json({ error: 'Faltan las imágenes' });
  try {
    res.json(await revisarConClaude(original, mejorada, texto(req.body?.pedido, 300) || 'todo el diseño', await correccionesDe(req.usuarioAutenticado!.empresa_id)));
  } catch (e) { responderError(res, e); }
});
