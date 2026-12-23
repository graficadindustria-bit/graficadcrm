export type Esquina = [number, number];

export interface Forma {
  /** 0 = contorno exterior, impar = hueco, par mayor que 0 = isla dentro de un hueco. */
  nivel: number;
  largoMM: number;
}

export interface Vector {
  formas: Forma[];
  anchoMM: number;
  altoMM: number;
  exterior: { n: number; largoMM: number };
  huecos: { n: number; largoMM: number };
  islas: { n: number; largoMM: number };
  largoTotalMM: number;
  /** Recorrido del cabezal para el grabado relleno, línea por línea. */
  rasterMM: number;
  /** Formas de menos de 1 mm. */
  detalleMin: number;
  /** Piezas separadas por color: el DXF lleva una capa por pieza, una al lado de la otra. */
  capas?: Capa[];
}

/** Una pieza que sale de un color del diseño. */
export interface Capa {
  nombre: string;
  color: [number, number, number];
  /** Hueco o pieza del mismo color del fondo. */
  encerrado: boolean;
  vector: Vector;
}

/** Qué clase de trabajo es: cambia cómo se vectoriza y qué se le pide a ChatGPT. */
export type Modo = 'logo' | 'borde' | 'colores' | 'armado' | 'esmerilado';

export interface Resultado {
  mejorada: HTMLCanvasElement;
  dpi: number | null;
  /** tenues: partes muy claras o de línea fina que se agregaron al diseño. */
  bn?: {
    umbral: number;
    invertida: boolean;
    tenues: number;
    /** Formas de color claro (amarillo, naranja, celeste) que se agregaron por su color. */
    colores: number;
    /** Parte del contorno que no se distingue del fondo (0 a 1), y dónde (posición relativa en la imagen). */
    dudoso: number;
    zonas: Esquina[];
  };
  /** Solo en procesarPiezas. */
  capas?: Capa[];
  vector: Vector;
  /** Parece una foto con fondo, sombras u objetos: los metros no sirven para cotizar. */
  foto: boolean;
  /** El borde se confunde con el fondo: el vector no sirve para cortar. */
  dudoso?: boolean;
  /** La imagen es muy chica: las letras finas pueden salir cortadas. */
  chica: boolean;
}

export interface OpcionesVector {
  anchoMM: number;
  /** 0 a 255. null = automático. */
  umbral?: number | null;
  /** null = automático según el fondo. */
  invertir?: boolean | null;
  suave?: number;
  /** false = no buscar partes tenues. */
  tenues?: boolean;
}

export const Imagen: {
  abrir(src: string): Promise<HTMLCanvasElement>;
  /** Esquinas en píxeles: arriba izquierda, arriba derecha, abajo derecha, abajo izquierda. */
  enderezar(foto: HTMLCanvasElement, esquinas: Esquina[]): HTMLCanvasElement;
  procesar(foto: HTMLCanvasElement, op: OpcionesVector): Promise<Resultado>;
  /** Una pieza por color. */
  procesarPiezas(foto: HTMLCanvasElement, op: OpcionesVector): Promise<Resultado>;
  /** Solo el contorno de la pieza, sin importar sus colores. */
  procesarBorde(foto: HTMLCanvasElement, op: OpcionesVector): Promise<Resultado>;
  /** Junta las piezas elegidas; `anchoMM` pasa a ser el ancho de ellas. */
  elegir(capas: Capa[], anchoMM: number): Vector;
  /** Si el cliente encerró algo con un marcador, devuelve solo eso. `toca`: puede haber quedado cortado. */
  marcaDelCliente(foto: HTMLCanvasElement): { lienzo: HTMLCanvasElement; toca: boolean } | null;
  /** Lo que se le pide a ChatGPT. */
  indicaciones(pedido: string, modo?: Modo, reglas?: string[]): string;
  /** Qué clase de trabajo dice la observación. null = no se nota. */
  modoPedido(texto: string): Modo | null;
  /** 'foto' = trae fondo u objetos; 'borde' = el contorno no se distingue; '' = sirve para cortar. */
  problema(r: Resultado, deFrente: boolean): '' | 'foto' | 'borde';
  svg(v: Vector, modo?: 'relleno' | 'corte'): string;
  /** Alinea el vector con otra versión de la imagen. Devuelve cuánto cambió la proporción (0 = igual). */
  ubicarSobre(foto: HTMLCanvasElement, v: Vector, op?: Pick<OpcionesVector, 'tenues'>): Promise<number>;
  dxf(v: Vector): string;
  superponer(foto: HTMLCanvasElement, v: Vector, max?: number, zonas?: Esquina[]): HTMLCanvasElement;
};
