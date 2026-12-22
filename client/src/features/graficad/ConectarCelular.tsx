import { useState } from 'react';
import { Copy, X } from 'lucide-react';
import { TEXTO_PRIMARIO, TEXTO_SECUNDARIO } from '../../lib/tema';
import { Boton } from '../../components/ui';

const APP = 'https://graficad-industria-grafica-orpin.vercel.app/cotizador/';

// El enlace lleva la dirección de la base y su clave pública (la misma que ya
// tiene cualquier navegador que abre el CRM). No da acceso a nada: para ver o
// subir cotizaciones hay que entrar con un usuario del CRM.
const enlaceConexion = () => {
  const datos = JSON.stringify({ u: String(import.meta.env.VITE_SUPABASE_URL).trim().replace(/\/+$/, ''), k: String(import.meta.env.VITE_SUPABASE_ANON_KEY).trim() });
  return `${APP}#crm=${btoa(datos).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
};

export default function ConectarCelular({ onCerrar }: { onCerrar: () => void }) {
  const [copiado, setCopiado] = useState(false);
  const enlace = enlaceConexion();
  const copiar = async () => {
    try { await navigator.clipboard.writeText(enlace); setCopiado(true); } catch { setCopiado(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(10,15,25,0.4)' }}>
      <div role="dialog" aria-modal="true" aria-label="Conectar celular" className="w-full rounded-xl p-4 flex flex-col gap-3 overflow-auto text-[13.5px]" style={{ maxWidth: 520, maxHeight: '94vh', backgroundColor: 'var(--surface)', color: TEXTO_SECUNDARIO }}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[15px] font-semibold" style={{ color: TEXTO_PRIMARIO }}>Conectar el cotizador del celular</span>
          <button aria-label="Cerrar" onClick={onCerrar} className="p-1"><X size={18} /></button>
        </div>
        <ol className="list-decimal pl-5 flex flex-col gap-1.5">
          <li>Copia este enlace y mándatelo por WhatsApp.</li>
          <li>Ábrelo en el celular y entra con tu usuario del CRM.</li>
          <li>Si ya instalaste la app en un iPhone, ábrela, ve a <b>Ajustes</b>, toca <b>Tengo un código de conexión</b> y pega el enlace.</li>
        </ol>
        <input readOnly aria-label="Enlace de conexión" value={enlace} onFocus={(e) => e.target.select()} className="w-full rounded-lg px-2.5 py-2 text-[12.5px]" style={{ border: '1px solid var(--line-2)', backgroundColor: 'var(--surface-2)', color: 'var(--fg)' }} />
        <p className="text-[12px]">Compártelo solo con tu equipo. Sin un usuario del CRM, el enlace no muestra nada.</p>
        <div><Boton variante="primario" icono={Copy} onClick={copiar}>{copiado ? 'Enlace copiado' : 'Copiar enlace'}</Boton></div>
      </div>
    </div>
  );
}
