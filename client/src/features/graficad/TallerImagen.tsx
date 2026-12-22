import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { AMBER, TEXTO_PRIMARIO, TEXTO_SECUNDARIO } from '../../lib/tema';
import { Boton } from '../../components/ui';
import { llamarBackend } from '../../lib/backend';
import { formatoNumero } from './tarifas';
import { indicacionesChatGPT } from './indicacionesImagen';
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

// Lo que Claude encontró al comparar la imagen mejorada con la original.
interface Revision { fiel: boolean; diferencias: string[]; dudas: string[]; textos: string[]; trabajo: Trabajo; motivo: string }

const MAX_IA = 1536; // px, lado mayor de la foto que se manda a la IA
function escalar(c: HTMLCanvasElement, w: number, h: number) {
  const r = document.createElement('canvas');
  r.width = Math.round(w);
  r.height = Math.round(h);
  const g = r.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, r.width, r.height);
  g.drawImage(c, 0, 0, r.width, r.height);
  return r;
}
async function pedirIA<T>(ruta: string, datos: unknown): Promise<T> {
  let r;
  try { r = await llamarBackend(`/ia/imagen/${ruta}`, datos); } catch { throw new Error('No hay conexión con el servidor.'); }
  if (!r.ok) throw new Error(r.error || 'La IA no respondió.');
  return r.data as T;
}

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

export default function TallerImagen({ archivo, reglas, onRecordar, onUsar, onCerrar }: {
  archivo: File;
  /** Correcciones del taller que ya se guardaron. */
  reglas: string[];
  /** Guarda una corrección para todos los trabajos. Devuelve el error, si hubo. */
  onRecordar: (nota: string) => Promise<string | null>;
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
  const [tenues, setTenues] = useState(true);
  const [trabajo, setTrabajo] = useState<Trabajo>('calado');
  const [ocupado, setOcupado] = useState<'' | 'vector' | 'usar' | 'chatgpt' | 'claude' | 'nota'>('');
  const [conIA, setConIA] = useState<HTMLCanvasElement | null>(null); // la que devolvió ChatGPT
  const [deforma, setDeforma] = useState(0); // cuánto cambió la proporción respecto de la foto
  const [pasos, setPasos] = useState(false); // ya se copiaron las indicaciones
  const [revision, setRevision] = useState<Revision | null>(null);
  const [iaLista, setIaLista] = useState(false);
  const [pedido, setPedido] = useState('');
  const [notaGuardada, setNotaGuardada] = useState(false);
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

  // Sin las claves en el servidor, los botones de IA no aparecen.
  useEffect(() => {
    let vigente = true;
    llamarBackend('/ia/imagen/estado', null, 'GET').then((r) => { if (vigente && r.ok) setIaLista(!!r.data.chatgpt); }).catch(() => {});
    return () => { vigente = false; };
  }, []);

  // Vista: la foto, las esquinas que se van marcando, o el vector sobre la foto.
  useEffect(() => {
    const c = lienzo.current;
    // Con IA, el vector se dibuja sobre la foto del cliente: así se ve si algo cambió.
    const base = esquinas ? original : verFoto && conIA ? conIA : foto;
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
  }, [original, foto, esquinas, res, verFoto, conIA]);

  const cambiarFoto = (c: HTMLCanvasElement | null) => {
    setFoto(c);
    setConIA(null);
    setRevision(null);
    setRes(null);
  };

  const marcar = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!esquinas || !original) return;
    const r = e.currentTarget.getBoundingClientRect();
    const nuevas: Esquina[] = [...esquinas, [((e.clientX - r.left) / r.width) * original.width, ((e.clientY - r.top) / r.height) * original.height]];
    if (nuevas.length < 4) return setEsquinas(nuevas);
    cambiarFoto(Imagen.enderezar(original, nuevas));
    setEsquinas(null);
    setRes(null);
  };

  const ancho = Number(anchoCm.replace(',', '.'));
  const vectorizar = async (mejorada = conIA) => {
    if (!foto) return;
    if (!(ancho > 0)) return setError('Falta el ancho real del diseño, en cm.');
    setError('');
    setOcupado('vector');
    await respiro();
    try {
      const r = await Imagen.procesar(mejorada ?? foto, { anchoMM: ancho * 10, umbral, invertir, tenues });
      setDeforma(mejorada ? await Imagen.ubicarSobre(foto, r.vector, { tenues }) : 0);
      setRes(r);
      setVerFoto(false);
    } catch (e) {
      setRes(null);
      setError(e instanceof Error ? e.message : 'No se pudo vectorizar.');
    } finally {
      setOcupado('');
    }
  };

  // ChatGPT mejora, Claude revisa y el programa de siempre traza y mide.
  const conInteligencia = async () => {
    if (!foto) return;
    if (!(ancho > 0)) return setError('Falta el ancho real del diseño, en cm.');
    setError('');
    setRes(null);
    setRevision(null);
    setNotaGuardada(false);
    setOcupado('chatgpt');
    try {
      const k = Math.min(1, MAX_IA / Math.max(foto.width, foto.height));
      const original = escalar(foto, foto.width * k, foto.height * k).toDataURL('image/jpeg', 0.92);
      const { imagen } = await pedirIA<{ imagen: string }>('mejorar', { imagen: original, ancho: foto.width, alto: foto.height, nota: pedido });
      const mejorada = await Imagen.abrir(imagen);
      setConIA(mejorada);
      setOcupado('claude');
      let aviso = '';
      try {
        const r = await pedirIA<Revision>('revisar', { original, mejorada: imagen });
        setRevision(r);
        setTrabajo(r.trabajo);
      } catch (e) { aviso = `Sin revisión de Claude: ${(e as Error).message} Compará vos la imagen con la original.`; }
      await vectorizar(mejorada);
      if (aviso) setError(aviso);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo mejorar con IA.');
    } finally {
      setOcupado('');
    }
  };

  // Con el ChatGPT del usuario, sin costo extra: sale la foto con las
  // indicaciones copiadas y vuelve la imagen mejorada.
  const llevarAChatGPT = async () => {
    if (!foto) return;
    setError('');
    const a = document.createElement('a');
    a.href = foto.toDataURL('image/png');
    a.download = `${archivo.name.replace(/\.[^.]+$/, '')}_para_chatgpt.png`;
    a.click();
    setPasos(true);
    try { await navigator.clipboard.writeText(indicacionesChatGPT(pedido, reglas)); } catch { setError('No se pudieron copiar las indicaciones. Copialas del recuadro.'); }
  };
  const traerMejorada = async (f: File | undefined) => {
    if (!f) return;
    const url = URL.createObjectURL(f);
    try {
      const c = await Imagen.abrir(url);
      setConIA(c);
      setRevision(null);
      setRes(null);
      setPasos(false);
      setError('');
      if (ancho > 0) await vectorizar(c);
    } catch { setError('No se pudo abrir esa imagen. Probá con un JPG o PNG.'); } finally { URL.revokeObjectURL(url); }
  };

  const recordar = async () => {
    setOcupado('nota');
    setError('');
    try {
      const fallo = await onRecordar(pedido.replace(/\s+/g, ' ').trim());
      if (fallo) setError(fallo); else setNotaGuardada(true);
    } finally { setOcupado(''); }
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
              {foto !== original && <Boton tamano="sm" variante="fantasma" onClick={() => cambiarFoto(original)}>Volver a la foto original</Boton>}
              <Boton tamano="sm" variante="primario" onClick={() => vectorizar()} disabled={!foto || !!ocupado}>{ocupado === 'vector' ? 'Trabajando…' : 'Mejorar y vectorizar'}</Boton>
            </div>
            <div className="rounded-lg px-3 py-2.5 flex flex-col gap-2 text-[12.5px]" style={{ backgroundColor: 'var(--surface-2)' }}>
              <span><b style={{ color: TEXTO_PRIMARIO }}>¿Foto borrosa?</b> Mejorala con tu ChatGPT, sin costo extra.</span>
              <label className="flex flex-col gap-1">
                Algo que ChatGPT deba saber (opcional)
                <input value={pedido} maxLength={300} onChange={(e) => { setPedido(e.target.value); setNotaGuardada(false); }} placeholder="Ej. La letra G lleva la barra recta" className="rounded-lg px-2.5 py-1.5 text-[14px]" style={borde} />
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                <Boton tamano="sm" onClick={llevarAChatGPT} disabled={!foto || !!ocupado}>1. Descargar foto y copiar indicaciones</Boton>
                <a href="https://chatgpt.com/" target="_blank" rel="noreferrer" className="underline px-1" style={{ color: TEXTO_PRIMARIO }}>2. Abrir ChatGPT</a>
                <label className="rounded-lg px-2.5 py-1.5 cursor-pointer font-medium" style={borde}>
                  3. Subir la imagen mejorada
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={!!ocupado} onChange={(e) => { traerMejorada(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                {pedido.trim().length >= 3 && <Boton tamano="sm" variante="fantasma" onClick={recordar} disabled={notaGuardada || !!ocupado}>{notaGuardada ? 'Guardada' : 'Recordar para todos los trabajos'}</Boton>}
              </div>
              {pasos && <span>En ChatGPT: adjuntá la foto descargada, pegá las indicaciones y descargá la imagen que te devuelva.</span>}
              {pasos && error && <textarea readOnly rows={5} value={indicacionesChatGPT(pedido, reglas)} aria-label="Indicaciones para ChatGPT" className="rounded-lg px-2.5 py-1.5" style={borde} />}
              {conIA && <span className="flex items-center gap-2 flex-wrap" style={{ color: TEXTO_PRIMARIO }}>Usando la imagen mejorada. <Boton tamano="sm" variante="fantasma" onClick={() => cambiarFoto(foto)} disabled={!!ocupado}>Quitarla</Boton></span>}
              {iaLista && <Boton tamano="sm" onClick={conInteligencia} disabled={!foto || !!ocupado}>
                {ocupado === 'chatgpt' ? 'ChatGPT mejora la imagen…' : ocupado === 'claude' ? 'Claude la compara…' : 'Hacerlo automático (con costo)'}
              </Boton>}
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
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={tenues} onChange={(e) => cambiar(() => setTenues(e.target.checked))} />
                  Incluir partes tenues o de línea fina
                </label>
                <span>Después apretá otra vez «Mejorar y vectorizar».</span>
              </div>
            </details>
          </>
        )}

        {revision && !esquinas && (
          <div className="rounded-lg px-3 py-2 text-[13px] flex flex-col gap-1" style={{ border: `1px solid ${revision.fiel && !revision.dudas.length ? 'var(--line-2)' : AMBER}` }}>
            <b style={{ color: TEXTO_PRIMARIO }}>{revision.fiel ? 'Claude: conserva el diseño original.' : 'Claude: el diseño cambió. Revisá antes de usar.'}</b>
            {revision.diferencias.map((d, i) => <span key={`d${i}`}>Cambió: {d}</span>)}
            {revision.dudas.map((d, i) => <span key={`q${i}`}>Preguntá al cliente: {d}</span>)}
            {revision.textos.length > 0 && <span>Texto leído: {revision.textos.join(' · ')}</span>}
            <span>Sugiere «{TRABAJOS[revision.trabajo]}»: {revision.motivo}</span>
          </div>
        )}

        {v && !esquinas && (
          <div className="flex flex-col gap-2 text-[13px]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span>La línea roja es el vector: revisá que siga el diseño.</span>
              <Boton tamano="sm" variante="fantasma" onClick={() => setVerFoto((x) => !x)}>{verFoto ? 'Ver el vector' : conIA ? 'Ver la imagen mejorada' : 'Ver solo la foto'}</Boton>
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
              {res.foto && <div role="alert" style={{ color: AMBER }}><b>No cotices todavía con estos metros.</b> Parece una foto con fondo, sombras u objetos, y también se contaron. Primero limpiá la imagen con ChatGPT y volvé a vectorizar.</div>}
              {res.chica && <div style={{ color: AMBER }}><b>La imagen es muy chica.</b> Las letras finas pueden salir cortadas: pedile al cliente la imagen original o mejorala con ChatGPT.</div>}
              {res.bn.colores > 0 && <div>Se {res.bn.colores === 1 ? 'incluyó 1 forma de color claro' : `incluyeron ${res.bn.colores} formas de color claro`} (amarillo, naranja, celeste).</div>}
              {res.bn.tenues > 0 && <div style={{ color: AMBER }}>{res.bn.tenues === 1 ? 'Se incluyó 1 parte tenue' : `Se incluyeron ${res.bn.tenues} partes tenues`} del diseño. Si no va, desmarcala en «Si el contorno no sigue bien el diseño».</div>}
              {Math.abs(deforma) > 0.03 && <div style={{ color: AMBER }}>La imagen mejorada no tiene la misma proporción que la foto ({formatoNumero(Math.abs(deforma) * 100, 0)} % de diferencia). Revisá que ChatGPT no haya deformado o cortado el diseño.</div>}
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
