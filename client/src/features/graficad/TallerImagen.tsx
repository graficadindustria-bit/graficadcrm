import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { AMBER, TEXTO_PRIMARIO, TEXTO_SECUNDARIO } from '../../lib/tema';
import { Boton } from '../../components/ui';
import { llamarBackend } from '../../lib/backend';
import { formatoNumero } from './tarifas';
import { Imagen, type Capa, type Esquina, type Modo, type Resultado, type Toque, type Vector } from './imagenVector.js';
import urlLetras from './letras.json?url';

// Formas de las letras (fuentes libres): solo se bajan cuando la foto tiene renglones de letras.
Imagen.letras = urlLetras;

// Taller de imagen: de la foto del cliente sale un DXF medido. Primero se dice
// qué se quiere de la imagen; después se toma solo eso, se pone de frente, se
// mejora, se vectoriza y se elige qué se hace con el diseño. Todo
// corre en el navegador; recién al apretar "Usar" se guarda algo.

export type Trabajo = 'calado' | 'silueta' | 'grabar_recortar' | 'grabar';

export interface FotoLista {
  dxf: File;
  referencia: File;
  trabajo: Trabajo;
  /** Minutos estimados de grabado relleno. 0 si solo se corta. */
  grabadoMin: number;
  /** El ítem pasa a cobrarse como vinilo esmerilado. */
  esmerilado: boolean;
}

// Supuesto hasta medirlo en la máquina: el mismo que usa la planilla.
const VELOCIDAD_GRABADO = 100; // mm/s

const TRABAJOS: Record<Trabajo, string> = {
  calado: 'Cortar todo',
  silueta: 'Cortar solo la silueta',
  grabar_recortar: 'Grabar y recortar',
  grabar: 'Solo grabar',
};
const MODOS: Record<Modo, string> = {
  logo: 'Logo o letras',
  letrero: 'Letras o logo en una pared (foto)',
  lineas: 'Dibujo de líneas grabado (lámparas, acrílico)',
  tocar: 'Pieza en una foto: la toco yo',
  borde: 'Solo el borde de la pieza',
  colores: 'Piezas separadas, una encima de otra',
  armado: 'Producto armado (varias piezas)',
  esmerilado: 'Vinilo esmerilado',
};
const ESQUINAS = ['arriba a la izquierda', 'arriba a la derecha', 'abajo a la derecha', 'abajo a la izquierda'];
const MAX_REFERENCIA = 1600; // px, lado mayor de la imagen que va al PDF

// Dónde está lo que pide la observación, según Claude. Esquinas de 0 a 1.
interface Analisis { encontrado: boolean; motivo: string; esquinas: { x: number; y: number }[]; modo: Modo; indicacion: string }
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
  const [entera, setEntera] = useState<HTMLCanvasElement | null>(null); // la imagen tal como llegó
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
  const [modo, setModo] = useState<Modo>('logo');
  const [modoElegido, setModoElegido] = useState(false); // lo eligió la persona: la observación ya no lo cambia
  const [elegidas, setElegidas] = useState<Capa[]>([]);
  const [marca, setMarca] = useState<{ toca: boolean } | null>(null);
  const [deFrente, setDeFrente] = useState(false); // se marcaron las 4 esquinas
  const [aMano, setAMano] = useState<Esquina[] | null>(null); // los 4 puntos, por si no quedó derecho
  const [toques, setToques] = useState<Toque[]>([]);
  const [noVa, setNoVa] = useState(false);
  const [revisado, setRevisado] = useState(false);
  const [ocupado, setOcupado] = useState<'' | 'vector' | 'analizar' | 'usar' | 'chatgpt' | 'claude' | 'nota'>('');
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
      .then((c) => {
        if (!vigente) return;
        const m = Imagen.marcaDelCliente(c);
        setEntera(c);
        setOriginal(m?.lienzo ?? c);
        setFoto(m?.lienzo ?? c);
        setMarca(m && { toca: m.toca });
      })
      .catch(() => { if (vigente) setError('No se pudo abrir la imagen. Probá con un JPG o PNG.'); })
      .finally(() => URL.revokeObjectURL(url));
    return () => { vigente = false; };
  }, [archivo]);

  // Sin las claves en el servidor, los botones de IA no aparecen.
  useEffect(() => {
    let vigente = true;
    llamarBackend('/ia/imagen/estado', null, 'GET').then((r) => { if (vigente && r.ok) setIaLista(!!r.data.chatgpt && !!r.data.claude); }).catch(() => {});
    return () => { vigente = false; };
  }, []);

  const problema = res ? Imagen.problema(res, deFrente) : '';
  const tocando = modo === 'tocar' && !esquinas && !res && !conIA;
  // Vista: la foto, las esquinas que se van marcando, o el vector sobre la foto.
  useEffect(() => {
    const c = lienzo.current;
    // Con IA, el vector se dibuja sobre la foto del cliente: así se ve si algo cambió.
    const base = esquinas ? original : verFoto && conIA ? conIA : foto;
    if (!c || !base) return;
    // Una foto sin limpiar no se muestra como si fuera un vector.
    const vista = res && problema !== 'foto' && !esquinas && !verFoto ? Imagen.superponer(base, res.vector, 1400, res.bn?.zonas) : base;
    const k = Math.min(1, 1400 / Math.max(vista.width, vista.height));
    c.width = Math.round(vista.width * k);
    c.height = Math.round(vista.height * k);
    const g = c.getContext('2d')!;
    g.drawImage(vista, 0, 0, c.width, c.height);
    if (tocando) toques.forEach((t) => {
      g.beginPath();
      g.arc(t.x * k, t.y * k, c.width / 80, 0, 2 * Math.PI);
      g.fillStyle = t.fuera ? '#ff1a1a' : '#19c25b';
      g.fill();
      g.strokeStyle = '#fff';
      g.lineWidth = 3;
      g.stroke();
    });
    g.fillStyle = '#ff1a1a';
    esquinas?.forEach(([x, y]) => {
      g.beginPath();
      g.arc(x * k, y * k, c.width / 90, 0, 2 * Math.PI);
      g.fill();
    });
  }, [original, foto, esquinas, res, problema, verFoto, conIA, tocando, toques]);

  const cambiarFoto = (c: HTMLCanvasElement | null) => {
    setFoto(c);
    setConIA(null);
    setRevision(null);
    setToques([]);
    setRes(null);
  };

  const marcar = async (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (tocando && foto) return setToques([...toques, { x: ((e.clientX - r.left) / r.width) * foto.width, y: ((e.clientY - r.top) / r.height) * foto.height, fuera: noVa }]);
    if (!esquinas || !original) return;
    const nuevas: Esquina[] = [...esquinas, [((e.clientX - r.left) / r.width) * original.width, ((e.clientY - r.top) / r.height) * original.height]];
    if (nuevas.length < 4) return setEsquinas(nuevas);
    const frente = Imagen.frontal(original, nuevas);
    setEsquinas(null);
    setOcupado('vector');
    await respiro();
    try {
      const recta = frente?.lienzo ?? Imagen.enderezar(original, nuevas);
      cambiarFoto((await Imagen.nivelar(recta))?.lienzo ?? recta);
      setAMano(nuevas);
      setDeFrente(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enderezar esa parte.');
    } finally {
      setOcupado('');
    }
  };
  const usarEntera = () => { setAMano(null); setOriginal(entera); setMarca(null); setDeFrente(false); cambiarFoto(entera); };

  const ancho = Number(anchoCm.replace(',', '.'));
  const observacion = pedido.replace(/\s+/g, ' ').trim();
  // Sin la observación no se trabaja: es lo que dice qué parte de la imagen interesa.
  const falta = () => {
    const f = observacion.length < 4 ? 'Falta la observación: escribí qué querés de esta imagen. Ej.: solo el logo, sin la pared.' : !(ancho > 0) ? 'Falta el ancho real del diseño, en cm.' : '';
    setError(f);
    return !!f;
  };

  const vectorizar = async (mejorada = conIA, base = foto, clase = modo, frente = deFrente, fuente = true) => {
    if (!base || falta()) return;
    if (clase === 'tocar' && !mejorada && !toques.some((t) => !t.fuera)) return setError('Tocá primero la pieza en la foto, sobre su material.');
    setOcupado('vector');
    setRevisado(false);
    await respiro();
    try {
      const op = { anchoMM: ancho * 10, umbral, invertir, tenues, toques, deFrente: frente, fuente };
      const imagen = mejorada ?? base;
      const r = await Imagen.hacer(imagen, clase, op, !!mejorada);
      setDeforma(mejorada && clase !== 'armado' ? await Imagen.ubicarSobre(base, r.vector, { tenues }) : 0);
      const visibles = r.capas?.filter((c) => !c.encerrado) ?? [];
      setElegidas(visibles.length ? visibles : r.capas ?? []);
      if (r.placa) setTrabajo('grabar_recortar'); else if (clase === 'lineas') setTrabajo('grabar'); else if (clase !== 'logo' && clase !== 'letrero') setTrabajo('calado');
      setRes(r);
      setVerFoto(false);
    } catch (e) {
      setRes(null);
      setError(e instanceof Error ? e.message : 'No se pudo vectorizar.');
    } finally {
      setOcupado('');
    }
  };
  const alternarCapa = (c: Capa) => {
    if (!res?.capas) return;
    const nuevas = res.capas.filter((x) => (x === c ? !elegidas.includes(c) : elegidas.includes(x)));
    if (!nuevas.length) return setError('Dejá al menos una pieza.');
    setError('');
    setElegidas(nuevas);
    setRevisado(false);
    setRes({ ...res, vector: Imagen.elegir(nuevas, ancho * 10) });
  };

  const nombrar = (c: Capa, nombre: string) => {
    const n = nombre.trim();
    if (!res?.capas || !n || res.capas.some((x) => x !== c && x.nombre === n)) return;
    const nuevo = { ...c, nombre: n };
    const nuevas = elegidas.map((x) => (x === c ? nuevo : x));
    setElegidas(nuevas);
    setRes({ ...res, capas: res.capas.map((x) => (x === c ? nuevo : x)), vector: Imagen.elegir(nuevas, ancho * 10) });
  };

  // Claude ubica lo que pide la observación, se pone de frente solo eso,
  // ChatGPT lo redibuja, el programa de siempre traza y mide, y Claude revisa.
  const conInteligencia = async () => {
    if (!original || falta()) return;
    setRes(null);
    setConIA(null);
    setRevision(null);
    setNotaGuardada(false);
    setOcupado('analizar');
    const reducir = (c: HTMLCanvasElement) => { const k = Math.min(1, MAX_IA / Math.max(c.width, c.height)); return escalar(c, c.width * k, c.height * k).toDataURL('image/jpeg', 0.92); };
    try {
      const a = await pedirIA<Analisis>('analizar', { imagen: reducir(original), pedido: observacion });
      if (!a.encontrado) throw new Error(`Claude no encontró lo que pide la observación. ${a.motivo}`.trim());
      const puntos = a.esquinas.map(({ x, y }): Esquina => [x * original.width, y * original.height]);
      const recta = Imagen.frontal(original, puntos)?.lienzo ?? Imagen.enderezar(original, puntos);
      const frente = (await Imagen.nivelar(recta))?.lienzo ?? recta;
      const clase = modoElegido ? modo : a.modo;
      setFoto(frente);
      setDeFrente(true);
      setModo(clase);
      setOcupado('chatgpt');
      const recorte = reducir(frente);
      const { imagen } = await pedirIA<{ imagen: string }>('mejorar', { imagen: recorte, ancho: frente.width, alto: frente.height, indicaciones: Imagen.indicaciones(`${observacion}. ${a.indicacion}`, clase, reglas) });
      const mejorada = await Imagen.abrir(imagen);
      setConIA(mejorada);
      setOcupado('claude');
      let aviso = '';
      let sugerido: Trabajo | null = null;
      try {
        const r = await pedirIA<Revision>('revisar', { original: recorte, mejorada: imagen, pedido: observacion });
        setRevision(r);
        sugerido = r.trabajo;
      } catch (e) { aviso = `Sin revisión de Claude: ${(e as Error).message} Compará vos la imagen con la original.`; }
      await vectorizar(mejorada, frente, clase, true);
      if (sugerido && clase === 'logo') setTrabajo(sugerido);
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
    if (observacion.length < 4) return void falta();
    setError('');
    const a = document.createElement('a');
    a.href = foto.toDataURL('image/png');
    a.download = `${archivo.name.replace(/\.[^.]+$/, '')}_para_chatgpt.png`;
    a.click();
    setPasos(true);
    try { await navigator.clipboard.writeText(Imagen.indicaciones(observacion, modo, reglas)); } catch { setError('No se pudieron copiar las indicaciones. Copialas del recuadro.'); }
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
      if (ancho > 0 && observacion) await vectorizar(c);
    } catch { setError('No se pudo abrir esa imagen. Probá con un JPG o PNG.'); } finally { URL.revokeObjectURL(url); }
  };

  const recordar = async () => {
    setOcupado('nota');
    setError('');
    try {
      const fallo = await onRecordar(observacion);
      if (fallo) setError(fallo); else setNotaGuardada(true);
    } finally { setOcupado(''); }
  };

  // Con una foto sin limpiar o un borde que no se distingue no hay medidas ni archivo de corte.
  const bloqueado = problema !== '';
  const conDudas = !bloqueado && !!res?.bn && res.bn.dudoso >= 0.02 && res.bn.zonas.length > 1;
  const v = bloqueado ? undefined : res?.vector;
  // En una placa transparente cada pieza ya dice si se corta o se graba.
  const placa = res?.placa ? v?.capas : undefined;
  const sumar = (piezas: Capa[], cuanto: (x: Vector) => number) => piezas.reduce((s, c) => s + cuanto(c.vector), 0);
  const rasterMM = !v ? 0 : placa ? sumar(placa.filter((c) => c.grabar), (x) => x.rasterMM) : trabajo === 'grabar' || trabajo === 'grabar_recortar' ? v.rasterMM : 0;
  const grabadoMin = Math.round((rasterMM / VELOCIDAD_GRABADO / 60) * 10) / 10;
  const nCorte = placa ? placa.filter((c) => !c.grabar).length : v?.exterior.n ?? 0;
  const corteM = !v ? 0 : placa ? sumar(placa.filter((c) => !c.grabar), (x) => x.largoTotalMM) / 1000 : trabajo === 'grabar' ? 0 : (trabajo === 'calado' ? v.largoTotalMM : v.exterior.largoMM) / 1000;

  // Lo que se corta por separado baja en un archivo por pieza.
  const sueltas = useMemo(() => (res && !bloqueado ? res.vector.capas ?? Imagen.figuras(res.vector, res.modo === 'lineas') : []), [res, bloqueado]);
  const bajarPiezas = () => {
    if (!v) return;
    const base = `${archivo.name.replace(/\.[^.]+$/, '')}_${Math.round(v.anchoMM / 10)}cm`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(Imagen.archivosPorPieza(sueltas, base));
    a.download = `${base}_piezas.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  const usar = async () => {
    if (!res || !v) return;
    setOcupado('usar');
    setError('');
    try {
      const nombre = `${archivo.name.replace(/\.[^.]+$/, '')}_${Math.round(v.anchoMM / 10)}cm`;
      const aCortar = placa?.filter((c) => !c.grabar) ?? [];
      const corte = aCortar.length ? { ...v, capas: aCortar } : trabajo === 'silueta' || trabajo === 'grabar_recortar' ? { ...v, formas: v.formas.filter((f) => f.nivel === 0) } : v;
      await onUsar({
        dxf: new File([Imagen.dxf(corte)], `${nombre}.dxf`, { type: 'application/dxf' }),
        referencia: await aJpg(res.mejorada, `${nombre}.jpg`),
        trabajo: placa ? (!aCortar.length ? 'grabar' : grabadoMin ? 'grabar_recortar' : 'calado') : trabajo,
        grabadoMin,
        esmerilado: modo === 'esmerilado',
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

        <canvas ref={lienzo} onClick={marcar} className="mx-auto rounded-lg" style={{ maxWidth: '100%', maxHeight: '46vh', border: '1px solid var(--line)', cursor: esquinas || tocando ? 'crosshair' : 'default' }} />

        {esquinas ? (
          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span>Tocá un punto <b style={{ color: TEXTO_PRIMARIO }}>{ESQUINAS[esquinas.length]}</b> del diseño, con un poco de margen. Se pone de frente solo.</span>
            <Boton tamano="sm" onClick={() => setEsquinas(null)}>Cancelar</Boton>
          </div>
        ) : (
          <>
            {marca && (
              <div className="text-[13px] flex items-center gap-2 flex-wrap" style={{ color: TEXTO_PRIMARIO }}>
                Vi una marca hecha a mano y tomé solo lo que encierra.{marca.toca && <span style={{ color: AMBER }}>El diseño llega hasta la marca: revisá que no haya quedado cortado.</span>}
                <Boton tamano="sm" variante="fantasma" onClick={usarEntera} disabled={!!ocupado}>Usar toda la imagen</Boton>
              </div>
            )}
            <label className="flex flex-col gap-1 text-[12.5px]">
              <b style={{ color: TEXTO_PRIMARIO }}>Observaciones: ¿qué querés de esta imagen? (obligatorio)</b>
              <textarea
                value={pedido}
                rows={2}
                maxLength={300}
                onChange={(e) => { setPedido(e.target.value); setNotaGuardada(false); }}
                onBlur={() => { const m = !modoElegido && Imagen.modoPedido(pedido); if (m && m !== modo) cambiar(() => setModo(m)); }}
                placeholder="Ej. Solo las letras «Recanto do GG», sin el dibujo tachado ni la pared"
                className="rounded-lg px-2.5 py-1.5 text-[14px]"
                style={borde}
              />
            </label>
            <div className="flex items-end gap-3 flex-wrap text-[12.5px]">
              <label className="flex flex-col gap-1">
                Ancho real del diseño (cm)
                <input inputMode="decimal" value={anchoCm} onChange={(e) => cambiar(() => setAnchoCm(e.target.value))} placeholder="Ej. 60" className="rounded-lg px-2.5 py-1.5 text-[14px]" style={{ ...borde, width: 130 }} />
              </label>
              <label className="flex flex-col gap-1">
                ¿Qué es?
                <select value={modo} onChange={(e) => cambiar(() => { setModo(e.target.value as Modo); setModoElegido(true); })} className="rounded-lg px-2.5 py-1.5 text-[14px]" style={borde}>
                  {(Object.keys(MODOS) as Modo[]).map((m) => <option key={m} value={m}>{MODOS[m]}</option>)}
                </select>
              </label>
              <Boton tamano="sm" onClick={() => setEsquinas([])} disabled={!original || !!ocupado}>Elegir el diseño y ponerlo de frente</Boton>
              {aMano && original && <Boton tamano="sm" variante="fantasma" onClick={() => { cambiarFoto(Imagen.enderezar(original, aMano)); setAMano(null); }} disabled={!!ocupado}>No quedó derecho: usar mis 4 esquinas</Boton>}
              {foto !== original && <Boton tamano="sm" variante="fantasma" onClick={() => { cambiarFoto(original); setDeFrente(false); setAMano(null); }}>Volver a la foto original</Boton>}
              <Boton tamano="sm" variante="primario" onClick={() => vectorizar()} disabled={!foto || !!ocupado}>{ocupado === 'vector' ? 'Trabajando…' : 'Mejorar y vectorizar'}</Boton>
            </div>
            {modo === 'tocar' && !conIA && (
              <div className="flex items-center gap-3 flex-wrap text-[13px]">
                <span><b style={{ color: TEXTO_PRIMARIO }}>Tocá en la foto el material de la pieza.</b> Si le falta una parte de otro tono, tocala también.</span>
                <label className="flex items-center gap-2"><input type="checkbox" checked={noVa} onChange={(e) => setNoVa(e.target.checked)} /> Lo que toco NO va</label>
                {res ? <Boton tamano="sm" onClick={() => setRes(null)} disabled={!!ocupado}>Agregar toques</Boton> : toques.length > 0 && <Boton tamano="sm" variante="fantasma" onClick={() => setToques([])} disabled={!!ocupado}>Borrar los {toques.length} toques</Boton>}
              </div>
            )}
            <div className="rounded-lg px-3 py-2.5 flex flex-col gap-2 text-[12.5px]" style={{ backgroundColor: 'var(--surface-2)' }}>
              <span><b style={{ color: TEXTO_PRIMARIO }}>¿Foto o imagen borrosa?</b> Tu ChatGPT dibuja solo lo que pide la observación, de frente y con líneas enteras. Sin costo extra.</span>
              <div className="flex items-center gap-2 flex-wrap">
                <Boton tamano="sm" onClick={llevarAChatGPT} disabled={!foto || !!ocupado}>1. Descargar foto y copiar indicaciones</Boton>
                <a href="https://chatgpt.com/" target="_blank" rel="noreferrer" className="underline px-1" style={{ color: TEXTO_PRIMARIO }}>2. Abrir ChatGPT</a>
                <label className="rounded-lg px-2.5 py-1.5 cursor-pointer font-medium" style={borde}>
                  3. Subir la imagen mejorada
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={!!ocupado} onChange={(e) => { traerMejorada(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                {observacion.length >= 4 && <Boton tamano="sm" variante="fantasma" onClick={recordar} disabled={notaGuardada || !!ocupado}>{notaGuardada ? 'Guardada' : 'Recordar para todos los trabajos'}</Boton>}
              </div>
              {pasos && <span>En ChatGPT: adjuntá la foto descargada, pegá las indicaciones y descargá la imagen que te devuelva.</span>}
              {pasos && error && <textarea readOnly rows={5} value={Imagen.indicaciones(observacion, modo, reglas)} aria-label="Indicaciones para ChatGPT" className="rounded-lg px-2.5 py-1.5" style={borde} />}
              {conIA && <span className="flex items-center gap-2 flex-wrap" style={{ color: TEXTO_PRIMARIO }}>Usando la imagen mejorada. <Boton tamano="sm" variante="fantasma" onClick={() => cambiarFoto(foto)} disabled={!!ocupado}>Quitarla</Boton></span>}
              {iaLista && <Boton tamano="sm" onClick={conInteligencia} disabled={!original || !!ocupado}>
                {ocupado === 'analizar' ? 'Claude busca el diseño…' : ocupado === 'chatgpt' ? 'ChatGPT lo redibuja…' : ocupado === 'claude' ? 'Claude la compara…' : 'Hacerlo automático (con costo)'}
              </Boton>}
            </div>
            <details className="text-[12.5px]">
              <summary className="cursor-pointer">Si el contorno no sigue bien el diseño</summary>
              <div className="flex items-center gap-4 flex-wrap pt-2">
                <label className="flex items-center gap-2">
                  Más claro o más oscuro
                  <input type="range" min={10} max={245} value={umbral ?? res?.bn?.umbral ?? 128} onChange={(e) => cambiar(() => setUmbral(Number(e.target.value)))} />
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={invertir ?? res?.bn?.invertida ?? false} onChange={(e) => cambiar(() => setInvertir(e.target.checked))} />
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

        {res && bloqueado && !esquinas && (
          <div role="alert" className="rounded-lg px-3 py-2 text-[13px]" style={{ border: `1px solid ${AMBER}`, color: AMBER }}>
            {problema === 'foto'
              ? <><b>Es una foto: así no se puede cotizar ni cortar.</b> También se tomarían el fondo, las sombras u objetos. Elegí el diseño y ponelo de frente, o usá los pasos de ChatGPT, que deja solo la pieza y rehace las líneas.</>
              : <><b>Así no se puede cortar: el borde no se distingue.</b> El brillo, la sombra o el degradado se confunden con el fondo (círculos naranjas). Usá los pasos de ChatGPT para dejarlo en colores planos.</>}
          </div>
        )}

        {res && v && !esquinas && (
          <div className="flex flex-col gap-2 text-[13px]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span>La línea roja es el vector: revisá que siga el diseño.</span>
              <Boton tamano="sm" variante="fantasma" onClick={() => setVerFoto((x) => !x)}>{verFoto ? 'Ver el vector' : conIA ? 'Ver la imagen mejorada' : 'Ver solo la foto'}</Boton>
            </div>
            {res.capas && (
              <div className="flex flex-col gap-1">
                <span>Piezas encontradas. Dejá marcadas las que van:</span>
                {res.capas.map((c) => (
                  <div key={c.nombre} className="flex items-center gap-2" style={{ color: TEXTO_PRIMARIO }}>
                    <input type="checkbox" aria-label={`Cortar ${c.nombre}`} checked={elegidas.includes(c)} onChange={() => alternarCapa(c)} disabled={!!ocupado} />
                    <i style={{ width: 20, height: 20, borderRadius: 5, border: '1px solid var(--line-2)', backgroundColor: `rgb(${c.color.join(',')})` }} />
                    <input defaultValue={c.nombre} maxLength={30} aria-label="Nombre de la pieza" onBlur={(e) => nombrar(c, e.target.value)} className="rounded-lg px-2 py-1" style={borde} />{c.encerrado && <small style={{ color: TEXTO_SECUNDARIO }}>(hueco o pieza del color del fondo)</small>}
                  </div>
                ))}
              </div>
            )}
            {res.placa && <span style={{ color: AMBER }}><b>Es una placa transparente.</b> El borde del cristal{res.placa === 'base' ? ', la base' : ''} y el grabado salen por separado: el grabado se graba y lo demás se corta.{res.placa === 'base' && ' El fondo de la base es supuesto (la foto no alcanza para medirlo) y no lleva ranura: medilos antes de cortar. El ancho que escribiste es el de la pieza más ancha.'}</span>}
            {!!res.letras?.length && <span style={{ color: AMBER }}><b>Reconocí el tipo de letra:</b> {res.letras.map((l) => `«${l.texto}» en ${l.fuente}`).join(', ')}. Puse esas letras con su forma exacta, la más parecida a la foto. Comparalas; si alguna no es igual, <button type="button" className="underline font-semibold" onClick={() => void vectorizar(conIA, foto, modo, deFrente, false)}>dejá las letras como en la foto</button>.</span>}
            {!conIA && !res.placa && (res.modo === 'letrero' || res.modo === 'lineas' || res.modo === 'tocar') && <span style={{ color: AMBER }}>{res.modo === 'letrero' ? 'Se sacaron las letras y figuras de la foto, sin la pared.' : res.modo === 'lineas' ? 'Son las líneas de grabado; el contorno de corte de la lámina no está incluido.' : 'Salió directo de la foto.'} Revisá que no falte ni sobre nada; si falta algo, usá los pasos de ChatGPT.</span>}
            {!res.placa && (modo === 'logo' || modo === 'letrero' || modo === 'lineas') && <div role="group" aria-label="Qué se hace con el diseño" className="flex gap-2 flex-wrap">
              {(Object.keys(TRABAJOS) as Trabajo[]).map((t) => (
                <Boton key={t} tamano="sm" variante={t === trabajo ? 'primario' : 'secundario'} aria-pressed={t === trabajo} onClick={() => setTrabajo(t)}>{TRABAJOS[t]}</Boton>
              ))}
            </div>}
            <div className="rounded-lg px-3 py-2 tabular-nums" style={{ backgroundColor: 'var(--surface-2)' }}>
              <b style={{ color: TEXTO_PRIMARIO }}>{formatoNumero(v.anchoMM / 10, 1)} × {formatoNumero(v.altoMM / 10, 1)} cm</b>
              {corteM > 0 && <> · <b style={{ color: TEXTO_PRIMARIO }}>{formatoNumero(corteM)} m</b> de corte · {nCorte} pieza{nCorte === 1 ? '' : 's'}</>}
              {grabadoMin > 0 && <> · ≈ <b style={{ color: TEXTO_PRIMARIO }}>{formatoNumero(grabadoMin, 1)} min</b> de grabado (estimado a {VELOCIDAD_GRABADO} mm/s)</>}
              {trabajo === 'calado' && v.islas.n > 0 && <div style={{ color: AMBER }}>{v.islas.n} pieza{v.islas.n === 1 ? ' queda' : 's quedan'} suelta{v.islas.n === 1 ? '' : 's'} dentro de un hueco.</div>}
              {conDudas && <div role="alert" style={{ color: AMBER }}><b>Revisá los círculos naranjas:</b> ahí el borde del diseño es dudoso.</div>}
              {modo === 'armado' && <div style={{ color: AMBER }}>Las ranuras y el espesor que no se ven en la foto son aproximados: confirmalos con el material antes de cortar.</div>}
              {res.chica && <div style={{ color: AMBER }}><b>La imagen es muy chica.</b> Las letras finas pueden salir cortadas: pedile al cliente la imagen original o mejorala con ChatGPT.</div>}
              {res.bn && res.bn.colores > 0 && <div>Se {res.bn.colores === 1 ? 'incluyó 1 forma de color claro' : `incluyeron ${res.bn.colores} formas de color claro`} (amarillo, naranja, celeste).</div>}
              {res.bn && res.bn.tenues > 0 && <div style={{ color: AMBER }}>{res.bn.tenues === 1 ? 'Se incluyó 1 parte tenue' : `Se incluyeron ${res.bn.tenues} partes tenues`} del diseño. Si no va, desmarcala en «Si el contorno no sigue bien el diseño».</div>}
              {Math.abs(deforma) > 0.03 && <div style={{ color: AMBER }}>La imagen mejorada no tiene la misma proporción que la foto ({formatoNumero(Math.abs(deforma) * 100, 0)} % de diferencia). Revisá que ChatGPT no haya deformado o cortado el diseño.</div>}
              {v.detalleMin > 0 && <div style={{ color: AMBER }}>{v.detalleMin} detalle{v.detalleMin === 1 ? '' : 's'} de menos de 1 mm: el láser los puede perder.</div>}
            </div>
            <label className="flex items-center gap-2" style={{ color: TEXTO_PRIMARIO }}>
              <input type="checkbox" checked={revisado} onChange={(e) => setRevisado(e.target.checked)} />
              Revisé que la línea roja sigue el diseño y está completa
            </label>
            {sueltas.length > 1 && <Boton onClick={bajarPiezas} disabled={!!ocupado || !revisado}>Descargar un archivo por {v.capas ? 'pieza' : 'figura'}: {sueltas.length} (ZIP)</Boton>}
            <Boton variante="primario" onClick={usar} disabled={!!ocupado || !revisado}>{ocupado === 'usar' ? 'Guardando…' : 'Usar en la cotización'}</Boton>
          </div>
        )}
        {error && <div role="alert" className="text-[13px]" style={{ color: AMBER }}>{error}</div>}
      </div>
    </div>
  );
}
