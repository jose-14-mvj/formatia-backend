// Perfil de formato: reglas que el CODIGO aplica al documento.
// La IA solo propone este JSON; nunca aplica el formato directamente.

export interface PerfilConfig {
  fuente: string;
  tamano: number; // puntos
  interlineado: number; // 1, 1.15, 1.5, 2
  margenesCm: number;
  sangriaCm: number; // sangria de primera linea
  estiloCitas: 'APA7' | 'IEEE';
  indice: boolean;
  numeracion: 'ninguna' | 'arriba-derecha' | 'abajo-centro';
  justificado: boolean;
  tituloNivel1Centrado: boolean;
  seccionesRequeridas: string[];
}

export const FUENTES = ['Times New Roman', 'Calibri', 'Arial', 'Cambria', 'Georgia', 'Verdana'];

export const PERFIL_POR_DEFECTO: PerfilConfig = {
  fuente: 'Times New Roman',
  tamano: 12,
  interlineado: 2,
  margenesCm: 2.54,
  sangriaCm: 1.27,
  estiloCitas: 'APA7',
  indice: true,
  numeracion: 'arriba-derecha',
  justificado: false,
  tituloNivel1Centrado: true,
  seccionesRequeridas: [],
};

function num(v: any, min: number, max: number, def: number): number {
  const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : Number(v);
  if (!isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

function bool(v: any, def: boolean): boolean {
  if (typeof v === 'boolean') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return def;
}

/** Valida y corrige cualquier objeto (por ejemplo, el que devuelve la IA). */
export function sanitizarPerfil(x: any): PerfilConfig {
  const d = PERFIL_POR_DEFECTO;
  x = x && typeof x === 'object' ? x : {};
  const fuente = FUENTES.find((f) => f.toLowerCase() === String(x.fuente || '').toLowerCase()) || d.fuente;
  const estilo = String(x.estiloCitas || '').toUpperCase().startsWith('IEEE') ? 'IEEE' : 'APA7';
  const numeracion = ['ninguna', 'arriba-derecha', 'abajo-centro'].includes(x.numeracion) ? x.numeracion : d.numeracion;
  const secciones = Array.isArray(x.seccionesRequeridas)
    ? x.seccionesRequeridas.map((s: any) => String(s).trim()).filter(Boolean).slice(0, 30)
    : [];
  return {
    fuente,
    tamano: num(x.tamano, 8, 20, d.tamano),
    interlineado: num(x.interlineado, 1, 3, d.interlineado),
    margenesCm: num(x.margenesCm, 1, 5, d.margenesCm),
    sangriaCm: num(x.sangriaCm, 0, 3, d.sangriaCm),
    estiloCitas: estilo,
    indice: bool(x.indice, d.indice),
    numeracion,
    justificado: bool(x.justificado, d.justificado),
    tituloNivel1Centrado: bool(x.tituloNivel1Centrado, d.tituloNivel1Centrado),
    seccionesRequeridas: secciones,
  };
}

export const PREDEFINIDOS: { nombre: string; config: PerfilConfig }[] = [
  { nombre: 'APA 7 (Times New Roman 12)', config: { ...PERFIL_POR_DEFECTO } },
  {
    nombre: 'APA 7 (Calibri 11)',
    config: { ...PERFIL_POR_DEFECTO, fuente: 'Calibri', tamano: 11 },
  },
  {
    nombre: 'IEEE (Times New Roman 10)',
    config: {
      ...PERFIL_POR_DEFECTO,
      tamano: 10,
      interlineado: 1,
      margenesCm: 2,
      sangriaCm: 0.5,
      estiloCitas: 'IEEE',
      justificado: true,
      numeracion: 'abajo-centro',
    },
  },
  {
    nombre: 'Informe simple (Arial 12, 1.5)',
    config: {
      ...PERFIL_POR_DEFECTO,
      fuente: 'Arial',
      interlineado: 1.5,
      margenesCm: 3,
      sangriaCm: 0,
      justificado: true,
      numeracion: 'abajo-centro',
    },
  },
];
