import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Un solo .env en la raíz del proyecto, compartido con el cliente (lo crea
// `npm run configurar`). Desde src/config/ o dist/config/ son tres niveles arriba.
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
dotenv.config({ path: path.join(raiz, '.env') });

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
  console.error('Faltan SUPABASE_URL / SUPABASE_SERVICE_KEY. En tu compu: corré `npm run configurar`. En el servidor: revisá los secretos de tu repo en GitHub.');
  process.exit(1);
}

export const env = {
  supabaseUrl: process.env.SUPABASE_URL as string,
  supabaseServiceKey: process.env.SUPABASE_SERVICE_KEY as string,
  port: Number(process.env.PORT) || 3001,
  // Opcional: sin clave, el botón "Sugerir con IA" avisa que no está configurado.
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  // Opcionales: mejorar la foto del cliente (ChatGPT) y revisarla (Claude) en el
  // cotizador. Son cuentas para programas, que se pagan por uso.
  openaiApiKey: (process.env.OPENAI_API_KEY || '').trim(),
  anthropicApiKey: (process.env.ANTHROPIC_API_KEY || '').trim(),
  iaImagenesPorDia: Number(process.env.IA_IMAGENES_POR_DIA) || 40,
  // Números (solo dígitos, con 591) a los que la IA SÍ responde sola, para probar.
  // Vacío = la IA nunca responde sola.
  iaAutoTelefonos: (process.env.IA_AUTO_TELEFONOS || '')
    .split(',')
    .map((n) => n.replace(/\D/g, ''))
    .filter(Boolean),
  // Números de las líneas (solo dígitos, con 591) donde el CRM no responde solo.
  lineasSoloRegistro: (process.env.LINEAS_SOLO_REGISTRO || '')
    .split(',')
    .map((n) => n.replace(/\D/g, ''))
    .filter(Boolean),
  // Carpeta donde se guardan las sesiones de WhatsApp. En el servidor apunta
  // fuera del código, para que publicar una versión nueva no obligue a
  // escanear el QR otra vez.
  authDir: process.env.AUTH_DIR || '.',
  // Sin definir: acepta cualquier origen (desarrollo). Definido: solo esos dominios.
  corsOrigin: process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim())
    : true,
};
