// Cálculo del cotizador de Graficad. Todo lo que es plata sale de acá, sin
// tocar la base: el componente solo junta los datos y muestra el resultado.
//
// Tarifas por defecto: las del Excel de corte (Bs 3 el minuto de láser,
// foam y MDF a 1 Bs por mm de espesor por metro, Alucobond Bs 18 el metro,
// router 5 % menos, factura 16 % más) y el COSTO de lámina de la tabla de
// Mundo Insumos del 12-11-2026, sin margen: el mismo que usa el cotizador del
// celular (graficad-web/cotizador/precios.js). El dueño las cambia desde
// "Catálogo y tarifas" y quedan guardadas en graficad_tarifas.

export type ModoCorte = 'minuto' | 'espesor' | 'metro';
export type Lamina = 'entera' | 'media' | 'cuarta' | 'ninguna';
export type Maquina = 'laser' | 'router';

export interface Material {
  id: string;
  nombre: string;
  color: string;
  /** Espesor en mm. */
  espesor: number;
  /** Precio de venta de la lámina 122 × 244 (Bs). null = todavía sin precio. */
  entera: number | null;
  /** Lámina 122 × 122. null = se calcula con `tarifas.factorMedia` sobre la entera. */
  media: number | null;
  /** Lámina 122 × 60. Sin precio (vacío) = la mitad de la media. */
  cuarta?: number | null;
  corte: ModoCorte;
  /** Solo para corte 'metro': Bs por metro lineal. */
  precioMetro?: number;
  /** Solo para corte 'minuto': velocidad de corte en mm/s. */
  velocidad?: number;
  /** true cuando la velocidad o el precio por metro es un supuesto, no del Excel. */
  supuesto?: boolean;
}

export interface Tarifas {
  laserMinuto: number;
  grabadoMinuto: number;
  descuentoRouter: number;
  factura: number;
  factorMedia: number;
  anticipo: number;
  validezDias: number;
  /** Separación entre piezas y contra el borde de la lámina, en cm. */
  separacionCorte: number;
  // Línea de WhatsApp desde la que salen las cotizaciones (la corporativa).
  // Vacía: sale por la línea del chat del cliente.
  lineaCotizaciones?: string | null;
  // Correcciones del taller que se suman a las indicaciones para mejorar fotos.
  reglasImagen?: string[];
  // Datos del PDF de la cotización (cabecera y pie).
  pdf?: Partial<DatosPdf>;
  materiales: Material[];
}

export interface DatosPdf {
  frase: string;
  autorFrase: string;
  email: string;
  telefonos: string;
  direccion: string;
  terminos: string;
}

export const PDF_POR_DEFECTO: DatosPdf = {
  frase: '"La persistencia es el camino del éxito."',
  autorFrase: 'Charles Chaplin.',
  email: 'graficad@gmail.com',
  telefonos: '(+591) 71020800 - 78794833',
  direccion: 'AV. ROCA Y CORONADO No. 225',
  terminos: 'El trabajo incluye la provisión de material y armado. Tiempo de entrega a coordinar.',
};

export const datosPdf = (t: Tarifas): DatosPdf => ({ ...PDF_POR_DEFECTO, ...t.pdf });

/** Vinilo esmerilado para vidrio: se cobra el metro lineal de rollo, más corte y colocación por m². */
export interface Esmerilado {
  tipo: string;
  /** Bs por metro lineal de rollo. */
  precioMetro: number;
  anchoCm: number;
  altoCm: number;
  rolloCm: number;
  manoM2: number;
  copias: number;
}
// Costos de Mundo Insumos del 12/11/2026, sin el 10 %.
export const ESMERILADOS: { tipo: string; precioMetro: number }[] = [
  { tipo: 'Esmerilado económico 60 mic', precioMetro: 30.7 },
  { tipo: 'Esmerilado gris 100 mic', precioMetro: 40 },
  { tipo: 'Esmerilado premium 100 mic', precioMetro: 61.8 },
];
export const esmeriladoNuevo = (rolloCm = 0): Esmerilado => ({ ...ESMERILADOS[0], anchoCm: 0, altoCm: 0, rolloCm, manoM2: 0, copias: 1 });
/** Metros de rollo: los paños van en el sentido que gasta menos. */
export const metrosEsmerilado = ({ anchoCm: a, altoCm: h, rolloCm: r, copias }: Esmerilado) =>
  a > 0 && h > 0 && r > 0 ? (Math.min(Math.ceil(a / r) * h, Math.ceil(h / r) * a) / 100) * Math.max(0, copias) : 0;
export const areaEsmerilado = (e: Esmerilado) => ((e.anchoCm * e.altoCm) / 1e4) * Math.max(0, e.copias);

export interface ItemCotizacion {
  id: string;
  descripcion: string;
  materialId: string;
  lamina: Lamina;
  laminas: number;
  maquina: Maquina;
  metros: number;
  /** Minutos que da RDWorks. null = se estima con la velocidad del material. */
  minutosRdworks: number | null;
  grabadoMin: number;
  piezas: number;
  /** Imagen de referencia que va en el PDF para el cliente. */
  imagen?: string | null;
  /** Piezas rectangulares a cortar (cm), para la vista previa de la plancha. */
  cortes?: { ancho: number; alto: number; cantidad: number }[];
  /** Archivo de corte (DXF, SVG o PLT) del que salen metros, minutos y piezas. */
  archivo?: ArchivoCorte | null;
  /** Si está, el ítem es vinilo esmerilado: no usa lámina ni máquina de corte. */
  esmerilado?: Esmerilado | null;
}

export interface ArchivoCorte {
  nombre: string;
  /** Archivo guardado para que el taller lo descargue. */
  url: string | null;
  /** Unidad en la que se interpreta el archivo (se puede corregir a mano). */
  unidad: 'mm' | 'cm' | 'in';
  unidadDetectada: 'mm' | 'cm' | 'in';
  /** Medidas tal como se leyeron con la unidad detectada, en mm. */
  largoMm: number;
  recorridoMm: number;
  contornos: number;
  anchoMm: number;
  altoMm: number;
  piezasMm: { ancho: number; alto: number; cantidad: number }[];
}

// Supuestos para estimar el tiempo de RDWorks desde el archivo: el cabezal se
// mueve en vacío a 200 mm/s y cada figura suma ~0,3 s de arranque y frenado.
const TRASLADO_MM_S = 200;
const PAUSA_FIGURA_S = 0.3;
const MM_POR_UNIDAD = { mm: 1, cm: 10, in: 25.4 } as const;

export const escalaArchivo = (a: ArchivoCorte) => MM_POR_UNIDAD[a.unidad] / MM_POR_UNIDAD[a.unidadDetectada];
export const metrosArchivo = (a: ArchivoCorte) => Math.round((a.largoMm * escalaArchivo(a)) / 10) / 100;
export const minutosArchivo = (a: ArchivoCorte, velocidad: number) =>
  ((a.largoMm * escalaArchivo(a)) / velocidad + (a.recorridoMm * escalaArchivo(a)) / TRASLADO_MM_S + a.contornos * PAUSA_FIGURA_S) / 60;
/** Piezas del archivo en cm, para la plancha. */
export const piezasArchivo = (a: ArchivoCorte) => {
  const k = escalaArchivo(a) / 10;
  return a.piezasMm.map((p) => ({ ancho: Math.round(p.ancho * k * 10) / 10, alto: Math.round(p.alto * k * 10) / 10, cantidad: p.cantidad }));
};

export interface DatosCotizacion {
  items: ItemCotizacion[];
  diseno: number;
  armado: number;
  instalacion: number;
  otros: number;
  conFactura: boolean;
  notas: string;
  /** Términos y condiciones del PDF. Vacío: los de "Catálogo y tarifas". */
  terminos?: string;
  /** Solo en las que llegan del cotizador del celular: ya vienen calculadas y acá no se editan. */
  celular?: CotizacionCelular;
}

/** Lo que manda graficad-web/cotizador/crm.js. Si se cambia uno, cambiar el otro. */
export interface CotizacionCelular {
  /** Número que vio el cliente en el PDF hecho con el celular. */
  numero: string;
  fecha: string;
  trabajo: string;
  nit: string;
  nota: string;
  subtotal: number;
  descuento: number;
  recargo: number;
  recargoNombre: string;
  factura_bs: number;
  total: number;
  lineas: { desc: string; det: string; taller: string; total: number }[];
  /** Fotos y diseños adjuntos, ya subidos al bucket `media`. */
  imagenes?: { nombre: string; url: string }[];
}

export const LAMINAS: Record<Lamina, { nombre: string; medida: string }> = {
  entera: { nombre: 'Entera', medida: '122 × 244 cm' },
  media: { nombre: 'Media', medida: '122 × 122 cm' },
  cuarta: { nombre: 'Cuarta', medida: '122 × 60 cm' },
  ninguna: { nombre: 'Material del cliente', medida: '' },
};

// ---------- Tarifas por defecto ----------

// mm/s en acrílico. 3 mm es del Excel; 10 mm sale de su ejemplo (Bs 12,50 el
// metro); el resto es un supuesto hasta medirlo en la máquina.
const VELOCIDAD_ACRILICO: Record<number, [number, boolean]> = { 0.5: [25, true], 1: [22, true], 1.5: [20, true], 2: [20, true], 3: [15, false], 4: [10, true], 5: [8, true], 10: [4, false] };

let siguienteId = 0;
const mat = (nombre: string, color: string, espesor: number, entera: number | null, media: number | null, corte: ModoCorte, extra: Partial<Material> = {}): Material => {
  const base: Material = { id: `m${++siguienteId}`, nombre, color, espesor, entera, media, corte, ...extra };
  if (corte === 'minuto' && base.velocidad === undefined) {
    const [v, sup] = VELOCIDAD_ACRILICO[espesor] ?? [10, true];
    base.velocidad = v;
    base.supuesto = sup;
  }
  return base;
};

export const TARIFAS_POR_DEFECTO: Tarifas = {
  laserMinuto: 3,
  grabadoMinuto: 5,
  descuentoRouter: 5,
  factura: 16,
  factorMedia: 0.54,
  anticipo: 70,
  validezDias: 7,
  separacionCorte: 0.5,
  materiales: [
    mat('Acrílico', 'Transparente', 2, 465, 251, 'minuto'),
    mat('Acrílico', 'Transparente', 3, 623, 330, 'minuto'),
    mat('Acrílico', 'Transparente', 4, 878.9, 458.5, 'minuto'),
    mat('Acrílico', 'Transparente', 5, 1018, 528, 'minuto'),
    mat('Acrílico', 'Transparente', 10, 2297, 1176.5, 'minuto'),
    mat('Acrílico', 'Blanco translúcido', 2, 493, 273, 'minuto'),
    mat('Acrílico', 'Blanco translúcido', 3, 674, 367, 'minuto'),
    mat('Acrílico', 'Blanco translúcido', 5, 995, null, 'minuto'),
    mat('Acrílico', 'Blanco lechoso', 2, 502, null, 'minuto'),
    mat('Acrílico', 'Negro', 2, 549, 293, 'minuto'),
    mat('Acrílico', 'Negro', 3, 674, null, 'minuto'),
    mat('Acrílico', 'Color', 2, 563, 293, 'minuto'),
    mat('Acrílico', 'Color', 3, 674, null, 'minuto'),
    mat('PVC foam', 'Blanco estándar', 3, 107, null, 'espesor'),
    mat('PVC foam', 'Blanco estándar', 5, 163, null, 'espesor'),
    mat('PVC foam', 'Blanco densidad media', 2, 121, null, 'espesor'),
    mat('PVC foam', 'Blanco densidad media', 3, 151, null, 'espesor'),
    mat('PVC foam', 'Blanco densidad media', 5, 205, null, 'espesor'),
    mat('PVC foam', 'Blanco densidad media', 10, 372, null, 'espesor'),
    mat('PVC foam', 'Blanco densidad media', 15, 511, null, 'espesor'),
    mat('PVC foam', 'Blanco densidad media', 20, 678, null, 'espesor'),
    mat('PVC foam', 'Blanco densidad alta', 2, 159, null, 'espesor'),
    mat('PVC foam', 'Blanco densidad alta', 3, 200, null, 'espesor'),
    mat('PVC foam', 'Blanco densidad alta', 5, 246, null, 'espesor'),
    mat('PVC foam', 'Negro', 3, 195, null, 'espesor'),
    mat('MDF', 'Crudo', 3, null, null, 'espesor'),
    mat('MDF', 'Crudo', 5.5, null, null, 'espesor'),
    mat('MDF', 'Crudo', 9, null, null, 'espesor'),
    mat('MDF', 'Crudo', 12, null, null, 'espesor'),
    mat('MDF', 'Crudo', 15, null, null, 'espesor'),
    mat('MDF', 'Crudo', 18, null, null, 'espesor'),
    mat('Alucobond', 'Blanco', 3, 418.5, null, 'metro', { precioMetro: 18 }),
    mat('Alucobond', 'Blanco', 4, 488, null, 'metro', { precioMetro: 18 }),
    mat('Alucobond', 'Negro', 3, 418.5, null, 'metro', { precioMetro: 18 }),
    mat('Alucobond', 'Negro', 4, 488, null, 'metro', { precioMetro: 18 }),
    mat('Alucobond', 'Plata', 3, 418.5, null, 'metro', { precioMetro: 18 }),
    mat('Alucobond', 'Plata', 4, 488, null, 'metro', { precioMetro: 18 }),
    mat('Alucobond', 'Rojo', 3, 418.5, null, 'metro', { precioMetro: 18 }),
    mat('PAI', 'Blanco', 0.5, 107, null, 'minuto'),
    mat('PAI', 'Blanco', 1, 195, null, 'minuto'),
    mat('PAI', 'Blanco', 1.5, 274, null, 'minuto'),
    mat('Metal', 'Plancha negra o galvanizada', 0.5, null, null, 'metro', { precioMetro: 15 }),
    mat('Metal', 'Plancha negra o galvanizada', 1, null, null, 'metro', { precioMetro: 19, supuesto: true }),
    mat('Metal', 'Plancha negra o galvanizada', 1.5, null, null, 'metro', { precioMetro: 23 }),
    mat('Metal', 'Plancha negra o galvanizada', 2, null, null, 'metro', { precioMetro: 30 }),
    mat('Acero dorado', 'Dorado', 0.7, null, null, 'metro', { precioMetro: 18 }),
  ],
};

/** Pone el costo de lámina de la tabla a los materiales que están en ella; lo demás queda como estaba. */
export function conCostosDeTabla(t: Tarifas): Tarifas {
  const clave = (m: Material) => `${m.nombre}|${m.color}|${m.espesor}`.trim().toLowerCase();
  const tabla = new Map(TARIFAS_POR_DEFECTO.materiales.filter((m) => m.entera !== null).map((m) => [clave(m), m]));
  return {
    ...t,
    materiales: t.materiales.map((m) => {
      const c = tabla.get(clave(m));
      return c ? { ...m, entera: c.entera, media: c.media, cuarta: null } : m;
    }),
  };
}

// ---------- Cálculo ----------

export const nombreMaterial = (m: Material) => `${m.nombre} ${m.color.toLowerCase()} ${String(m.espesor).replace('.', ',')} mm`;

export function precioLamina(m: Material, lamina: Lamina, t: Tarifas): number {
  if (lamina === 'ninguna' || m.entera === null) return 0;
  const media = m.media ?? m.entera * t.factorMedia;
  return lamina === 'entera' ? m.entera : lamina === 'media' ? media : (m.cuarta ?? media / 2);
}

export interface CalculoItem {
  material: Material | undefined;
  precioMaterial: number;
  minutos: number | null;
  corte: number;
  detalleCorte: string;
  descuentoRouter: number;
  grabado: number;
  total: number;
}

export function calcularItem(item: ItemCotizacion, t: Tarifas): CalculoItem {
  if (item.esmerilado) {
    const e = item.esmerilado, metros = metrosEsmerilado(e);
    const precioMaterial = metros * e.precioMetro;
    const corte = metros ? areaEsmerilado(e) * e.manoM2 : 0;
    const detalleCorte = `${formatoNumero(areaEsmerilado(e))} m² × Bs ${formatoNumero(e.manoM2)}/m²`;
    return { material: undefined, precioMaterial, minutos: null, corte, detalleCorte, descuentoRouter: 0, grabado: 0, total: precioMaterial + corte };
  }
  const m = t.materiales.find((x) => x.id === item.materialId);
  if (!m) return { material: undefined, precioMaterial: 0, minutos: null, corte: 0, detalleCorte: '', descuentoRouter: 0, grabado: 0, total: 0 };
  const precioMaterial = precioLamina(m, item.lamina, t) * Math.max(0, item.laminas);
  let minutos: number | null = null;
  let corte = 0;
  let detalleCorte = '';
  if (m.corte === 'minuto') {
    minutos = item.minutosRdworks ?? (item.archivo && Math.abs(item.metros - metrosArchivo(item.archivo)) < 0.01 ? minutosArchivo(item.archivo, m.velocidad || 10) : (item.metros * 1000) / (m.velocidad || 10) / 60);
    corte = minutos * t.laserMinuto;
    detalleCorte = `${formatoNumero(minutos, 1)} min × Bs ${formatoNumero(t.laserMinuto)}/min`;
  } else if (m.corte === 'espesor') {
    corte = item.metros * m.espesor;
    detalleCorte = `${formatoNumero(item.metros, 1)} m × Bs ${formatoNumero(m.espesor)}/m`;
  } else {
    corte = item.metros * (m.precioMetro || 0);
    detalleCorte = `${formatoNumero(item.metros, 1)} m × Bs ${formatoNumero(m.precioMetro || 0)}/m`;
  }
  const descuentoRouter = item.maquina === 'router' ? (corte * t.descuentoRouter) / 100 : 0;
  const grabado = item.grabadoMin * t.grabadoMinuto;
  return { material: m, precioMaterial, minutos, corte, detalleCorte, descuentoRouter, grabado, total: precioMaterial + corte - descuentoRouter + grabado };
}

export interface CalculoCotizacion {
  items: CalculoItem[];
  subtotal: number;
  factura: number;
  total: number;
  anticipo: number;
}

export function calcularCotizacion(d: DatosCotizacion, t: Tarifas): CalculoCotizacion {
  const items = d.items.map((i) => calcularItem(i, t));
  const subtotal = items.reduce((s, i) => s + i.total, 0) + d.diseno + d.armado + d.instalacion + d.otros;
  const factura = d.conFactura ? (subtotal * t.factura) / 100 : 0;
  const total = redondear(subtotal + factura);
  return { items, subtotal, factura, total, anticipo: redondear((total * t.anticipo) / 100) };
}

const redondear = (n: number) => Math.round(n * 100) / 100;

export const formatoNumero = (n: number, decimales = 2) =>
  n.toLocaleString('es-BO', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
export const formatoBs = (n: number) => `Bs ${formatoNumero(n)}`;
export const numeroCotizacion = (n: number) => `COT-${String(n).padStart(4, '0')}`;

// ---------- Textos para enviar o copiar ----------

/** Cómo se llama el ítem cuando no se escribió qué es. */
export const nombreItem = (item: ItemCotizacion, c: CalculoItem) =>
  item.descripcion.trim() || (item.esmerilado ? 'Vinilo esmerilado para vidrio' : c.material ? nombreMaterial(c.material) : 'Trabajo');

/** Lo que recibe el cliente por WhatsApp: solo descripción y precios. */
export function textoParaCliente(numero: string, cliente: string, d: DatosCotizacion, t: Tarifas): string {
  const c = calcularCotizacion(d, t);
  const lineas = d.items.map((item, i) => {
    const ci = c.items[i];
    const desc = nombreItem(item, ci);
    const mat = ci.material ? ` (${nombreMaterial(ci.material)}, corte ${item.maquina === 'laser' ? 'láser' : 'CNC'})` : '';
    return `• ${desc}${item.descripcion.trim() ? mat : ''}: ${formatoBs(ci.total)}`;
  });
  if (d.diseno) lineas.push(`• Diseño: ${formatoBs(d.diseno)}`);
  if (d.armado) lineas.push(`• Armado: ${formatoBs(d.armado)}`);
  if (d.instalacion) lineas.push(`• Instalación: ${formatoBs(d.instalacion)}`);
  if (d.otros) lineas.push(`• Otros: ${formatoBs(d.otros)}`);
  if (c.factura) lineas.push(`• Factura (${t.factura} %): ${formatoBs(c.factura)}`);
  return [
    `*Cotización Graficad ${numero}*`,
    cliente,
    '',
    ...lineas,
    '',
    `*Total: ${formatoBs(c.total)}*`,
    `Anticipo ${t.anticipo} % para iniciar: ${formatoBs(c.anticipo)}`,
    `Válida ${t.validezDias} días.`,
  ].join('\n');
}

/** Orden de corte para el taller: lo técnico, sin precios de venta al cliente. */
export function textoOrdenCorte(numero: string, cliente: string, d: DatosCotizacion, t: Tarifas): string {
  const c = calcularCotizacion(d, t);
  const bloques = d.items.map((item, i) => {
    const ci = c.items[i];
    const m = ci.material;
    const e = item.esmerilado;
    if (e) return [
      `${i + 1}. ${nombreItem(item, ci)}`,
      `   Material: ${e.tipo}, rollo de ${formatoNumero(e.rolloCm, 0)} cm: ${formatoNumero(metrosEsmerilado(e))} m`,
      `   Vidrio: ${formatoNumero(e.anchoCm, 1)} × ${formatoNumero(e.altoCm, 1)} cm × ${e.copias}`,
      ...(item.imagen ? [`   Referencia: ${item.imagen}`] : []),
      ...(item.archivo?.url ? [`   Archivo: ${item.archivo.url}`] : []),
    ].join('\n');
    return [
      `${i + 1}. ${item.descripcion.trim() || 'Pieza'}`,
      `   Material: ${m ? nombreMaterial(m) : '—'}`,
      `   Lámina: ${item.lamina === 'ninguna' ? 'la trae el cliente' : `${item.laminas} × ${LAMINAS[item.lamina].nombre.toLowerCase()} (${LAMINAS[item.lamina].medida})`}`,
      `   Máquina: ${item.maquina === 'laser' ? 'láser' : 'CNC router'}`,
      `   Corte: ${formatoNumero(item.metros, 1)} m${ci.minutos !== null ? ` · ${formatoNumero(ci.minutos, 1)} min ${item.minutosRdworks !== null ? '(RDWorks)' : `(estimado ${item.archivo && Math.abs(item.metros - metrosArchivo(item.archivo)) < 0.01 ? 'del archivo ' : ''}a ${m?.velocidad} mm/s)`}` : ''}`,
      ...(item.grabadoMin ? [`   Grabado relleno: ${item.grabadoMin} min`] : []),
      ...(item.cortes?.some((p) => p.ancho > 0 && p.alto > 0) ? [`   Medidas: ${item.cortes.filter((p) => p.ancho > 0 && p.alto > 0).map((p) => `${formatoNumero(p.ancho, 1)} × ${formatoNumero(p.alto, 1)} cm × ${p.cantidad}`).join(', ')}`] : []),
      `   Piezas: ${item.piezas}`,
      ...(item.imagen ? [`   Referencia: ${item.imagen}`] : []),
      ...(item.archivo?.url ? [`   Archivo: ${item.archivo.url}`] : []),
    ].join('\n');
  });
  return [`*Orden de corte ${numero.replace('COT', 'OC')}*`, `Cliente: ${cliente}`, '', ...bloques, ...(d.notas.trim() ? ['', `Notas: ${d.notas.trim()}`] : [])].join('\n');
}

export function itemNuevo(t: Tarifas): ItemCotizacion {
  const primero = t.materiales.find((m) => m.nombre === 'Acrílico' && m.espesor === 3) || t.materiales[0];
  return { id: crypto.randomUUID(), descripcion: '', materialId: primero?.id || '', lamina: 'media', laminas: 1, maquina: 'laser', metros: 0, minutosRdworks: null, grabadoMin: 0, piezas: 1 };
}

export const datosNuevos = (t: Tarifas): DatosCotizacion => ({ items: [itemNuevo(t)], diseno: 0, armado: 0, instalacion: 0, otros: 0, conFactura: false, notas: '' });
