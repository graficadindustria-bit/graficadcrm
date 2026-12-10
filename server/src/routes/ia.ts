import { Router } from 'express';
import { requiereRol } from '../middleware/autenticacion.js';
import { pedirRespuestaIA } from '../whatsapp/ia-respuesta.js';

export const iaRouter = Router();

// Botón "Sugerir IA" del chat: devuelve un borrador; NO envía nada.
iaRouter.post(
  '/ia/sugerir',
  requiereRol('dueno', 'supervisor', 'vendedor', 'atendedor_online'),
  async (req, res) => {
    const { conversacion_id } = req.body ?? {};
    if (!conversacion_id || typeof conversacion_id !== 'string') {
      return res.status(400).json({ error: 'Falta conversacion_id' });
    }
    const r = await pedirRespuestaIA(conversacion_id);
    if (!r.texto) return res.status(r.status).json({ error: r.error });
    res.json({ texto: r.texto });
  },
);
