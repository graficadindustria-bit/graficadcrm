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
}

export interface Resultado {
  mejorada: HTMLCanvasElement;
  dpi: number | null;
  /** tenues: partes muy claras o de línea fina que se agregaron al diseño. */
  bn: {
    umbral: number;
    invertida: boolean;
    tenues: number;
    /** Formas de color claro (amarillo, naranja, celeste) que se agregaron por su color. */
    colores: number;
  };
  vector: Vector;
  /** Parece una foto con fondo, sombras u objetos: los metros no sirven para cotizar. */
  foto: boolean;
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
  /** Alinea el vector con otra versión de la imagen. Devuelve cuánto cambió la proporción (0 = igual). */
  ubicarSobre(foto: HTMLCanvasElement, v: Vector, op?: Pick<OpcionesVector, 'tenues'>): Promise<number>;
  dxf(v: Vector): string;
  superponer(foto: HTMLCanvasElement, v: Vector, max?: number): HTMLCanvasElement;
};
