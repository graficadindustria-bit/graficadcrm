import { Copy, X } from 'lucide-react';
import { TEXTO_PRIMARIO, TEXTO_SECUNDARIO, TEXTO_TERCIARIO } from '../../lib/tema';
import { Boton } from '../../components/ui';
import { formatoBs, type CotizacionCelular } from './tarifas';

interface Props {
  numero: string;
  cliente: string;
  telefono: string | null;
  datos: CotizacionCelular;
  onCerrar: () => void;
  onCopiar: (texto: string) => void;
}

// Cotización hecha en la calle con el cotizador del celular. Se ve tal como se
// le entregó al cliente; para cambiarla se edita en el celular.
export default function DetalleCelular({ numero, cliente, telefono, datos: d, onCerrar, onCopiar }: Props) {
  const orden = [`*Orden de corte ${numero.replace('COT', 'OC')}*`, `Cliente: ${cliente}`, ...(d.trabajo ? [`Trabajo: ${d.trabajo}`] : []), '', ...d.lineas.map((l, i) => `${i + 1}. ${l.desc}${l.taller ? `\n   ${l.taller}` : ''}`)].join('\n');
  const totales: [string, number][] = [['Descuento', -d.descuento], [d.recargoNombre || 'Recargo', d.recargo], ['Factura', d.factura_bs]];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(10,15,25,0.4)' }}>
      <div role="dialog" aria-modal="true" aria-label={`Cotización ${numero}`} className="w-full rounded-xl p-4 flex flex-col gap-3 overflow-auto text-[13.5px]" style={{ maxWidth: 620, maxHeight: '94vh', backgroundColor: 'var(--surface)', color: TEXTO_SECUNDARIO }}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[15px] font-semibold" style={{ color: TEXTO_PRIMARIO }}>{numero} · {cliente}</div>
            <div className="text-[12px]">{[`En el celular: ${d.numero}`, telefono && `+${telefono}`, d.nit && `NIT ${d.nit}`, d.trabajo].filter(Boolean).join(' · ')}</div>
          </div>
          <button aria-label="Cerrar" onClick={onCerrar} className="p-1"><X size={18} /></button>
        </div>
        <table className="w-full tabular-nums">
          <tbody>
            {d.lineas.map((l, i) => (
              <tr key={i} style={{ borderBottom: '1px solid var(--line)' }}>
                <td className="py-1.5 pr-3" style={{ color: TEXTO_PRIMARIO }}>{l.desc}<div className="text-[12px]" style={{ color: TEXTO_TERCIARIO }}>{l.det}</div></td>
                <td className="py-1.5 text-right whitespace-nowrap" style={{ color: TEXTO_PRIMARIO }}>{formatoBs(l.total)}</td>
              </tr>
            ))}
            {totales.filter(([, v]) => v).map(([t, v]) => (
              <tr key={t} style={{ borderBottom: '1px solid var(--line)' }}><td className="py-1.5 pr-3">{t}</td><td className="py-1.5 text-right whitespace-nowrap">{formatoBs(v)}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="text-right text-[20px] font-bold tabular-nums" style={{ color: TEXTO_PRIMARIO }}>{formatoBs(d.total)}</div>
        {!!d.imagenes?.length && (
          <div className="flex gap-2 flex-wrap">
            {d.imagenes.map((im) => (
              <a key={im.url} href={im.url} target="_blank" rel="noreferrer" title={`Abrir ${im.nombre}`}>
                <img src={im.url} alt={im.nombre} className="rounded-lg object-contain" style={{ height: 130, maxWidth: 200, border: '1px solid var(--line)', backgroundColor: '#fff' }} />
              </a>
            ))}
          </div>
        )}
        {d.nota && <div><b>Nota:</b> {d.nota}</div>}
        <div className="flex items-center gap-3 flex-wrap">
          <Boton variante="secundario" icono={Copy} onClick={() => onCopiar(orden)}>Copiar orden de corte</Boton>
          <span className="text-[12px]" style={{ color: TEXTO_TERCIARIO }}>Para cambiarla, edítala en el celular.</span>
        </div>
      </div>
    </div>
  );
}
