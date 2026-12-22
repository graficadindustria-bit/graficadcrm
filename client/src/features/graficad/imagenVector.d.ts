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
  bn: { umbral: number; invertida: boolean };
  vector: Vector;
}

export interface OpcionesVector {
  anchoMM: number;
  /** 0 a 255. null = automático. */
  umbral?: number | null;
  /** null = automático según el fondo. */
  invertir?: boolean | null;
  suave?: number;
}

export const Imagen: {
  abrir(src: string): Promise<HTMLCanvasElement>;
  /** Esquinas en píxeles: arriba izquierda, arriba derecha, abajo derecha, abajo izquierda. */
  enderezar(foto: HTMLCanvasElement, esquinas: Esquina[]): HTMLCanvasElement;
  procesar(foto: HTMLCanvasElement, op: OpcionesVector): Promise<Resultado>;
  dxf(v: Vector): string;
  superponer(foto: HTMLCanvasElement, v: Vector, max?: number): HTMLCanvasElement;
};
