import { MARCADOR, Referencia } from './citas';
import { PerfilConfig } from './perfil';

export interface Hallazgo {
  nivel: 'error' | 'aviso';
  mensaje: string;
}

/** Verificador de reglas: revisa el proyecto contra el perfil de formato elegido. */
export function verificar(proy: any, perfil: PerfilConfig, caratulaCampos: string[] | null): {
  cumple: boolean;
  errores: number;
  avisos: number;
  hallazgos: Hallazgo[];
} {
  const h: Hallazgo[] = [];
  const err = (m: string) => h.push({ nivel: 'error', mensaje: m });
  const av = (m: string) => h.push({ nivel: 'aviso', mensaje: m });

  const secciones: any[] = proy.secciones || [];
  const refs: Referencia[] = proy.referencias || [];

  if (secciones.length === 0) err('El documento no tiene secciones.');
  secciones.forEach((s, i) => {
    if (!(s.titulo || '').trim()) err(`La seccion ${i + 1} no tiene titulo.`);
    else if (!(s.texto || '').trim()) av(`La seccion "${s.titulo}" esta vacia.`);
    if (/^[^a-z]*[A-Z]{2}[A-Z\s\d\W]{10,}$/.test((s.texto || '').trim()) ) {
      av(`La seccion "${s.titulo}" parece estar escrita toda en mayusculas.`);
    }
    if (/ {3,}/.test(s.texto || '')) av(`La seccion "${s.titulo}" tiene espacios repetidos.`);
  });

  for (const req of perfil.seccionesRequeridas || []) {
    const ok = secciones.some((s) => (s.titulo || '').toLowerCase().includes(req.toLowerCase()));
    if (!ok) err(`Falta la seccion requerida: "${req}".`);
  }

  // Citas y referencias
  const citadas = new Set<number>();
  const invalidas = new Set<number>();
  for (const s of secciones) {
    for (const m of (s.texto || '').matchAll(MARCADOR)) {
      const n = parseInt(m[1], 10);
      if (n >= 1 && n <= refs.length) citadas.add(n);
      else invalidas.add(n);
    }
  }
  invalidas.forEach((n) => err(`La cita [cita:${n}] no corresponde a ninguna referencia cargada.`));
  refs.forEach((r, i) => {
    const n = i + 1;
    if (!(r.titulo || '').trim()) err(`La referencia ${n} no tiene titulo.`);
    if (!(r.anio || '').trim()) av(`La referencia ${n} no tiene anio (se usara "s. f.").`);
    if ((r.autores || []).length === 0) av(`La referencia ${n} no tiene autor.`);
    if (r.tipo === 'articulo' && !r.revista) av(`La referencia ${n} es un articulo pero no tiene revista.`);
    if (r.tipo === 'web' && !r.url) av(`La referencia ${n} es web pero no tiene URL.`);
    for (const a of r.autores || []) {
      if (!a.includes(',')) av(`En la referencia ${n}, el autor "${a}" deberia escribirse como "Apellido, N.".`);
    }
    if (!citadas.has(n)) av(`La referencia ${n} no se cita en el texto (usa [cita:${n}]).`);
  });
  if (refs.length === 0 && /\[cita:\d+\]/.test(secciones.map((s) => s.texto).join(' '))) {
    err('Hay citas en el texto pero no hay referencias cargadas.');
  }

  // Caratula
  const datos = proy.datosCaratula || {};
  if (caratulaCampos) {
    for (const c of caratulaCampos) if (!(datos[c] || '').trim()) av(`El campo de caratula "${c}" esta vacio.`);
  } else {
    if (!(datos.titulo || '').trim()) av('La caratula no tiene titulo.');
    if (!(datos.autor || '').trim()) av('La caratula no tiene autor.');
  }

  if (perfil.indice && !secciones.some((s) => (s.titulo || '').trim())) {
    av('El perfil pide indice pero no hay titulos que listar.');
  }

  const errores = h.filter((x) => x.nivel === 'error').length;
  return { cumple: errores === 0, errores, avisos: h.length - errores, hallazgos: h };
}
