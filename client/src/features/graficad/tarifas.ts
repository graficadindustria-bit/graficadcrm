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
  /** % que se suma sobre material y diseño, según cuánto suman los dos (Bs). */
  pequenoHasta: number;
  utilidadPequeno: number;
  medianoHasta: number;
  utilidadMediano: number;
  utilidadGrande: number;
  /** Bs por cada doblado, sin importar el tamaño. */
  doblado: number;
  /** Lona con la impresión incluida, Bs por m². Precio final: sin utilidad encima. */
  lonaM2: number;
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
  /** Solo en los ítems de lona impresa: metros cuadrados en total. */
  lonaM2?: number;
  /** Total de doblados del ítem. */
  dobleces?: number;
  piezas: number;
  /** Imagen de referencia que va en el PDF para el cliente. */
  imagen?: string | null;
  /** Piezas rectangulares a cortar (cm), para la vista previa de la plancha. */
  cortes?: { ancho: number; alto: number; cantidad: number }[];
  /** Archivo de corte (DXF, SVG o PLT) del que salen metros, minutos y piezas. */
  archivo?: ArchivoCorte | null;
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
  /**
   * % de utilidad sobre material y diseño. null: según el tamaño del trabajo.
   * Sin dato: cotización anterior a la utilidad, no se suma.
   */
  utilidad?: number | null;
  /** Monto escrito a mano: depende de la complejidad de cada trabajo. */
  pintura?: number;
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
  pequenoHasta: 200,
  utilidadPequeno: 150,
  medianoHasta: 1000,
  utilidadMediano: 100,
  utilidadGrande: 70,
  doblado: 10,
  lonaM2: 30,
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
  utilidad: number;
  doblado: number;
  minutos: number | null;
  corte: number;
  detalleCorte: string;
  descuentoRouter: number;
  grabado: number;
  total: number;
}

// La utilidad va sobre el material a precio de compra (y sobre el diseño, en
// calcularCotizacion). El corte, el grabado y el doblado ya son precios de venta.
export function calcularItem(item: ItemCotizacion, t: Tarifas, utilidadPct = 0): CalculoItem {
  if (item.lonaM2 !== undefined) {
    return { material: undefined, precioMaterial: 0, utilidad: 0, doblado: 0, minutos: null, corte: 0, detalleCorte: '', descuentoRouter: 0, grabado: 0, total: item.lonaM2 * t.lonaM2 };
  }
  const m = t.materiales.find((x) => x.id === item.materialId);
  if (!m) return { material: undefined, precioMaterial: 0, utilidad: 0, doblado: 0, minutos: null, corte: 0, detalleCorte: '', descuentoRouter: 0, grabado: 0, total: 0 };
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
  const utilidad = (precioMaterial * utilidadPct) / 100;
  const doblado = (item.dobleces || 0) * t.doblado;
  return { material: m, precioMaterial, utilidad, doblado, minutos, corte, detalleCorte, descuentoRouter, grabado, total: precioMaterial + utilidad + corte - descuentoRouter + grabado + doblado };
}

export interface CalculoCotizacion {
  items: CalculoItem[];
  /** El % que se aplicó. */
  utilidadPct: number;
  /** Diseño con su utilidad: lo que ve el cliente. */
  diseno: number;
  subtotal: number;
  factura: number;
  total: number;
  anticipo: number;
}

// Al pasar un límite el % baja, así que nunca se cobra menos que el tope del
// tamaño anterior: un trabajo más caro no puede salir más barato.
export function utilidadPorTamano(costo: number, t: Tarifas): number {
  if (costo <= t.pequenoHasta) return t.utilidadPequeno;
  const minimoMediano = t.pequenoHasta * (1 + t.utilidadPequeno / 100);
  const [pct, minimo] = costo <= t.medianoHasta
    ? [t.utilidadMediano, minimoMediano]
    : [t.utilidadGrande, Math.max(minimoMediano, t.medianoHasta * (1 + t.utilidadMediano / 100))];
  return Math.max(pct, (minimo / costo - 1) * 100);
}

export function calcularCotizacion(d: DatosCotizacion, t: Tarifas): CalculoCotizacion {
  const costo = d.items.reduce((s, i) => s + calcularItem(i, t).precioMaterial, 0) + d.diseno;
  const utilidadPct = d.utilidad === null ? utilidadPorTamano(costo, t) : d.utilidad || 0;
  const items = d.items.map((i) => calcularItem(i, t, utilidadPct));
  const diseno = d.diseno * (1 + utilidadPct / 100);
  const subtotal = items.reduce((s, i) => s + i.total, 0) + diseno + d.armado + d.instalacion + d.otros + (d.pintura || 0);
  const factura = d.conFactura ? (subtotal * t.factura) / 100 : 0;
  const total = redondear(subtotal + factura);
  return { items, utilidadPct, diseno, subtotal, factura, total, anticipo: redondear((total * t.anticipo) / 100) };
}

const redondear = (n: number) => Math.round(n * 100) / 100;

/** Nombre del ítem cuando no se escribió una descripción. */
export const tituloItem = (item: ItemCotizacion, m: Material | undefined) =>
  item.lonaM2 !== undefined ? 'Lona impresa' : m ? nombreMaterial(m) : 'Trabajo';

export const formatoNumero = (n: number, decimales = 2) =>
  n.toLocaleString('es-BO', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
export const formatoBs = (n: number) => `Bs ${formatoNumero(n)}`;
export const numeroCotizacion = (n: number) => `COT-${String(n).padStart(4, '0')}`;

// ---------- Textos para enviar o copiar ----------

/** Lo que recibe el cliente por WhatsApp: solo descripción y precios. */
export function textoParaCliente(numero: string, cliente: string, d: DatosCotizacion, t: Tarifas): string {
  const c = calcularCotizacion(d, t);
  const lineas = d.items.map((item, i) => {
    const ci = c.items[i];
    const desc = item.descripcion.trim() || tituloItem(item, ci.material);
    const mat = item.lonaM2 !== undefined ? ` (lona impresa, ${formatoNumero(item.lonaM2)} m²)` : ci.material ? ` (${nombreMaterial(ci.material)}, corte ${item.maquina === 'laser' ? 'láser' : 'CNC'})` : '';
    return `• ${desc}${item.descripcion.trim() ? mat : ''}: ${formatoBs(ci.total)}`;
  });
  if (d.pintura) lineas.push(`• Pintura: ${formatoBs(d.pintura)}`);
  if (c.diseno) lineas.push(`• Diseño: ${formatoBs(c.diseno)}`);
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
    if (item.lonaM2 !== undefined) {
      return [
        `${i + 1}. ${item.descripcion.trim() || 'Lona impresa'}`,
        `   Lona impresa: ${formatoNumero(item.lonaM2)} m²`,
        `   Piezas: ${item.piezas}`,
        ...(item.imagen ? [`   Referencia: ${item.imagen}`] : []),
      ].join('\n');
    }
    return [
      `${i + 1}. ${item.descripcion.trim() || 'Pieza'}`,
      `   Material: ${m ? nombreMaterial(m) : '—'}`,
      `   Lámina: ${item.lamina === 'ninguna' ? 'la trae el cliente' : `${item.laminas} × ${LAMINAS[item.lamina].nombre.toLowerCase()} (${LAMINAS[item.lamina].medida})`}`,
      `   Máquina: ${item.maquina === 'laser' ? 'láser' : 'CNC router'}`,
      `   Corte: ${formatoNumero(item.metros, 1)} m${ci.minutos !== null ? ` · ${formatoNumero(ci.minutos, 1)} min ${item.minutosRdworks !== null ? '(RDWorks)' : `(estimado ${item.archivo && Math.abs(item.metros - metrosArchivo(item.archivo)) < 0.01 ? 'del archivo ' : ''}a ${m?.velocidad} mm/s)`}` : ''}`,
      ...(item.grabadoMin ? [`   Grabado relleno: ${item.grabadoMin} min`] : []),
      ...(item.cortes?.some((p) => p.ancho > 0 && p.alto > 0) ? [`   Medidas: ${item.cortes.filter((p) => p.ancho > 0 && p.alto > 0).map((p) => `${formatoNumero(p.ancho, 1)} × ${formatoNumero(p.alto, 1)} cm × ${p.cantidad}`).join(', ')}`] : []),
      `   Piezas: ${item.piezas}`,
      ...(item.dobleces ? [`   Doblados: ${item.dobleces}`] : []),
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

export const datosNuevos = (t: Tarifas): DatosCotizacion => ({ items: [itemNuevo(t)], diseno: 0, armado: 0, instalacion: 0, otros: 0, utilidad: null, pintura: 0, conFactura: false, notas: '' });
