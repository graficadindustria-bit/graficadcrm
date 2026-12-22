import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { AMBER, TEXTO_PRIMARIO, TEXTO_SECUNDARIO } from '../../lib/tema';
import { Boton } from '../../components/ui';
import { formatoNumero } from './tarifas';
import { Imagen, type Esquina, type Resultado } from './imagenVector.js';

// Taller de imagen: de la foto del cliente sale un DXF medido. Se pone de
// frente, se mejora, se vectoriza y se elige qué se hace con el diseño. Todo
// corre en el navegador; recién al apretar "Usar" se guarda algo.

export type Trabajo = 'calado' | 'silueta' | 'grabar_recortar' | 'grabar';

export interface FotoLista {
  dxf: File;
  referencia: File;
  trabajo: Trabajo;
  /** Minutos estimados de grabado relleno. 0 si solo se corta. */
  grabadoMin: number;
}

// Supuesto hasta medirlo en la máquina: el mismo que usa la planilla.
const VELOCIDAD_GRABADO = 100; // mm/s

const TRABAJOS: Record<Trabajo, string> = {
  calado: 'Cortar todo',
  silueta: 'Cortar solo la silueta',
  grabar_recortar: 'Grabar y recortar',
  grabar: 'Solo grabar',
};
const ESQUINAS = ['arriba a la izquierda', 'arriba a la derecha', 'abajo a la derecha', 'abajo a la izquierda'];
const MAX_REFERENCIA = 1600; // px, lado mayor de la imagen que va al PDF

const respiro = () => new Promise((r) => setTimeout(r, 30));

async function aJpg(c: HTMLCanvasElement, nombre: string): Promise<File> {
  const k = Math.min(1, MAX_REFERENCIA / Math.max(c.width, c.height));
  const chico = document.createElement('canvas');
  chico.width = Math.round(c.width * k);
  chico.height = Math.round(c.height * k);
  chico.getContext('2d')!.drawImage(c, 0, 0, chico.width, chico.height);
  const blob = await new Promise<Blob | null>((ok) => chico.toBlob(ok, 'image/jpeg', 0.88));
  if (!blob) throw new Error('No se pudo preparar la imagen.');
  return new File([blob], nombre, { type: 'image/jpeg' });
}

export default function TallerImagen({ archivo, onUsar, onCerrar }: {
  archivo: File;
  onUsar: (r: FotoLista) => Promise<void>;
  onCerrar: () => void;
}) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [original, setOriginal] = useState<HTMLCanvasElement | null>(null);
  const [foto, setFoto] = useState<HTMLCanvasElement | null>(null);
  const [esquinas, setEsquinas] = useState<Esquina[] | null>(null); // null = no se está marcando
  const [res, setRes] = useState<Resultado | null>(null);
  const [verFoto, setVerFoto] = useState(false);
  const [anchoCm, setAnchoCm] = useState('');
  const [umbral, setUmbral] = useState<number | null>(null);
  const [invertir, setInvertir] = useState<boolean | null>(null);
  const [trabajo, setTrabajo] = useState<Trabajo>('calado');
  const [ocupado, setOcupado] = useState<'' | 'vector' | 'usar'>('');
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    const url = URL.createObjectURL(archivo);
    Imagen.abrir(url)
      .then((c) => { if (vigente) { setOriginal(c); setFoto(c); } })
      .catch(() => { if (vigente) setError('No se pudo abrir la imagen. Probá con un JPG o PNG.'); })
      .finally(() => URL.revokeObjectURL(url));
    return () => { vigente = false; };
  }, [archivo]);

  // Vista: la foto, las esquinas que se van marcando, o el vector sobre la foto.
  useEffect(() => {
    const c = lienzo.current;
    const base = esquinas ? original : foto;
    if (!c || !base) return;
    const vista = res && !esquinas && !verFoto ? Imagen.superponer(base, res.vector, 1400) : base;
    const k = Math.min(1, 1400 / Math.max(vista.width, vista.height));
    c.width = Math.round(vista.width * k);
    c.height = Math.round(vista.height * k);
    const g = c.getContext('2d')!;
    g.drawImage(vista, 0, 0, c.width, c.height);
    g.fillStyle = '#ff1a1a';
    esquinas?.forEach(([x, y]) => {
      g.beginPath();
      g.arc(x * k, y * k, c.width / 90, 0, 2 * Math.PI);
      g.fill();
    });
  }, [original, foto, esquinas, res, verFoto]);

  const marcar = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!esquinas || !original) return;
    const r = e.currentTarget.getBoundingClientRect();
    const nuevas: Esquina[] = [...esquinas, [((e.clientX - r.left) / r.width) * original.width, ((e.clientY - r.top) / r.height) * original.height]];
    if (nuevas.length < 4) return setEsquinas(nuevas);
    setFoto(Imagen.enderezar(original, nuevas));
    setEsquinas(null);
    setRes(null);
  };

  const ancho = Number(anchoCm.replace(',', '.'));
  const vectorizar = async () => {
    if (!foto) return;
    if (!(ancho > 0)) return setError('Falta el ancho real del diseño, en cm.');
    setError('');
    setOcupado('vector');
    await respiro();
    try {
      setRes(await Imagen.procesar(foto, { anchoMM: ancho * 10, umbral, invertir }));
      setVerFoto(false);
    } catch (e) {
      setRes(null);
      setError(e instanceof Error ? e.message : 'No se pudo vectorizar.');
    } finally {
      setOcupado('');
    }
  };

  const v = res?.vector;
  const grabadoMin = v && (trabajo === 'grabar' || trabajo === 'grabar_recortar') ? Math.round((v.rasterMM / VELOCIDAD_GRABADO / 60) * 10) / 10 : 0;
  const corteM = !v || trabajo === 'grabar' ? 0 : (trabajo === 'calado' ? v.largoTotalMM : v.exterior.largoMM) / 1000;

  const usar = async () => {
    if (!res || !v) return;
    setOcupado('usar');
    setError('');
    try {
      const nombre = `${archivo.name.replace(/\.[^.]+$/, '')}_${Math.round(v.anchoMM / 10)}cm`;
      const corte = trabajo === 'silueta' || trabajo === 'grabar_recortar' ? { ...v, formas: v.formas.filter((f) => f.nivel === 0) } : v;
      await onUsar({
        dxf: new File([Imagen.dxf(corte)], `${nombre}.dxf`, { type: 'application/dxf' }),
        referencia: await aJpg(res.mejorada, `${nombre}.jpg`),
        trabajo,
        grabadoMin,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo usar la foto.');
      setOcupado('');
    }
  };

  // Cualquier cambio en los datos deja viejo el vector: hay que hacerlo de nuevo.
  const cambiar = (hacer: () => void) => { hacer(); setRes(null); };
  const borde = { border: '1px solid var(--line-2)', backgroundColor: 'var(--surface)', color: TEXTO_PRIMARIO };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(10,15,25,0.4)' }}>
      <div role="dialog" aria-modal="true" aria-label="Foto del cliente" className="w-full rounded-xl p-4 flex flex-col gap-3 overflow-auto" style={{ maxWidth: 720, maxHeight: '94vh', backgroundColor: 'var(--surface)', color: TEXTO_SECUNDARIO }}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[15px] font-semibold" style={{ color: TEXTO_PRIMARIO }}>Foto del cliente</span>
          <button aria-label="Cerrar" onClick={onCerrar} disabled={!!ocupado} className="p-1"><X size={18} /></button>
        </div>

        <canvas ref={lienzo} onClick={marcar} className="mx-auto rounded-lg" style={{ maxWidth: '100%', maxHeight: '46vh', border: '1px solid var(--line)', cursor: esquinas ? 'crosshair' : 'default' }} />

        {esquinas ? (
          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span>Tocá la esquina de <b style={{ color: TEXTO_PRIMARIO }}>{ESQUINAS[esquinas.length]}</b> del diseño.</span>
            <Boton tamano="sm" onClick={() => setEsquinas(null)}>Cancelar</Boton>
          </div>
        ) : (
          <>
            <div className="flex items-end gap-3 flex-wrap text-[12.5px]">
              <label className="flex flex-col gap-1">
                Ancho real del diseño (cm)
                <input inputMode="decimal" value={anchoCm} onChange={(e) => cambiar(() => setAnchoCm(e.target.value))} placeholder="Ej. 60" className="rounded-lg px-2.5 py-1.5 text-[14px]" style={{ ...borde, width: 130 }} />
              </label>
              <Boton tamano="sm" onClick={() => setEsquinas([])} disabled={!original || !!ocupado}>Poner de frente</Boton>
              {foto !== original && <Boton tamano="sm" variante="fantasma" onClick={() => cambiar(() => setFoto(original))}>Volver a la foto original</Boton>}
              <Boton tamano="sm" variante="primario" onClick={vectorizar} disabled={!foto || !!ocupado}>{ocupado === 'vector' ? 'Trabajando…' : 'Mejorar y vectorizar'}</Boton>
            </div>
            <details className="text-[12.5px]">
              <summary className="cursor-pointer">Si el contorno no sigue bien el diseño</summary>
              <div className="flex items-center gap-4 flex-wrap pt-2">
                <label className="flex items-center gap-2">
                  Más claro o más oscuro
                  <input type="range" min={10} max={245} value={umbral ?? res?.bn.umbral ?? 128} onChange={(e) => cambiar(() => setUmbral(Number(e.target.value)))} />
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={invertir ?? res?.bn.invertida ?? false} onChange={(e) => cambiar(() => setInvertir(e.target.checked))} />
                  Diseño claro sobre fondo oscuro
                </label>
                <span>Después apretá otra vez «Mejorar y vectorizar».</span>
              </div>
            </details>
          </>
        )}

        {v && !esquinas && (
          <div className="flex flex-col gap-2 text-[13px]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span>La línea roja es el vector: revisá que siga el diseño.</span>
              <Boton tamano="sm" variante="fantasma" onClick={() => setVerFoto((x) => !x)}>{verFoto ? 'Ver el vector' : 'Ver solo la foto'}</Boton>
            </div>
            <div role="group" aria-label="Qué se hace con el diseño" className="flex gap-2 flex-wrap">
              {(Object.keys(TRABAJOS) as Trabajo[]).map((t) => (
                <Boton key={t} tamano="sm" variante={t === trabajo ? 'primario' : 'secundario'} aria-pressed={t === trabajo} onClick={() => setTrabajo(t)}>{TRABAJOS[t]}</Boton>
              ))}
            </div>
            <div className="rounded-lg px-3 py-2 tabular-nums" style={{ backgroundColor: 'var(--surface-2)' }}>
              <b style={{ color: TEXTO_PRIMARIO }}>{formatoNumero(v.anchoMM / 10, 1)} × {formatoNumero(v.altoMM / 10, 1)} cm</b>
              {corteM > 0 && <> · <b style={{ color: TEXTO_PRIMARIO }}>{formatoNumero(corteM)} m</b> de corte · {v.exterior.n} pieza{v.exterior.n === 1 ? '' : 's'}</>}
              {grabadoMin > 0 && <> · ≈ <b style={{ color: TEXTO_PRIMARIO }}>{formatoNumero(grabadoMin, 1)} min</b> de grabado (estimado a {VELOCIDAD_GRABADO} mm/s)</>}
              {trabajo === 'calado' && v.islas.n > 0 && <div style={{ color: AMBER }}>{v.islas.n} pieza{v.islas.n === 1 ? ' queda' : 's quedan'} suelta{v.islas.n === 1 ? '' : 's'} dentro de un hueco.</div>}
              {v.detalleMin > 0 && <div style={{ color: AMBER }}>{v.detalleMin} detalle{v.detalleMin === 1 ? '' : 's'} de menos de 1 mm: el láser los puede perder.</div>}
            </div>
            <Boton variante="primario" onClick={usar} disabled={!!ocupado}>{ocupado === 'usar' ? 'Guardando…' : 'Usar en la cotización'}</Boton>
          </div>
        )}
        {error && <div role="alert" className="text-[13px]" style={{ color: AMBER }}>{error}</div>}
      </div>
    </div>
  );
}
