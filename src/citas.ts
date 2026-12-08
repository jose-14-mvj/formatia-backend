// Citas y referencias (APA 7 e IEEE) generadas por reglas de codigo.

export interface Referencia {
  tipo: 'libro' | 'articulo' | 'web';
  autores: string[]; // "Apellido, N."
  anio: string;
  titulo: string;
  editorial?: string;
  revista?: string;
  volumen?: string;
  numero?: string;
  paginas?: string;
  sitio?: string;
  url?: string;
  doi?: string;
}

export interface Seg {
  t: string;
  i?: boolean; // cursiva
}

export const MARCADOR = /\[cita:(\d+)\]/g;

function apellido(a: string): string {
  return (a || '').split(',')[0].trim();
}

function unirAutoresApa(autores: string[]): string {
  const a = autores.map((x) => x.trim()).filter(Boolean);
  if (a.length === 0) return '';
  if (a.length === 1) return a[0];
  if (a.length === 2) return `${a[0]} y ${a[1]}`;
  if (a.length <= 20) return `${a.slice(0, -1).join(', ')} y ${a[a.length - 1]}`;
  return `${a.slice(0, 19).join(', ')} ... ${a[a.length - 1]}`;
}

export function citaEnTexto(refs: Referencia[], n: number, estilo: string): string | null {
  const r = refs[n - 1];
  if (!r) return null;
  if (estilo === 'IEEE') return `[${n}]`;
  const aut = (r.autores || []).map(apellido).filter(Boolean);
  const anio = r.anio || 's. f.';
  if (aut.length === 0) {
    const corto = (r.titulo || 'Sin titulo').split(/\s+/).slice(0, 4).join(' ');
    return `("${corto}", ${anio})`;
  }
  if (aut.length === 1) return `(${aut[0]}, ${anio})`;
  if (aut.length === 2) return `(${aut[0]} y ${aut[1]}, ${anio})`;
  return `(${aut[0]} et al., ${anio})`;
}

/** Reemplaza [cita:N] por la cita segun el estilo. Devuelve el texto y las citas invalidas. */
export function reemplazarCitas(texto: string, refs: Referencia[], estilo: string) {
  const invalidas: number[] = [];
  const usadas: number[] = [];
  const out = (texto || '').replace(MARCADOR, (_m, g) => {
    const n = parseInt(g, 10);
    const c = citaEnTexto(refs, n, estilo);
    if (c === null) {
      invalidas.push(n);
      return `[cita:${n}?]`;
    }
    usadas.push(n);
    return c;
  });
  return { texto: out, invalidas, usadas };
}

function fin(s: string): string {
  s = (s || '').trim();
  if (!s) return '';
  return /[.?!]$/.test(s) ? s : s + '.';
}

function enlace(r: Referencia): string {
  if (r.doi) return /^https?:/.test(r.doi) ? r.doi : `https://doi.org/${r.doi}`;
  return r.url || '';
}

export function referenciaSegs(r: Referencia, estilo: string, n: number): Seg[] {
  return estilo === 'IEEE' ? ieee(r, n) : apa(r);
}

function apa(r: Referencia): Seg[] {
  const segs: Seg[] = [];
  const aut = unirAutoresApa(r.autores || []);
  const anio = `(${r.anio || 's. f.'}).`;
  const link = enlace(r);
  if (r.tipo === 'articulo') {
    segs.push({ t: `${aut ? fin(aut) + ' ' : ''}${anio} ${fin(r.titulo)} ` });
    if (r.revista) segs.push({ t: r.revista, i: true });
    if (r.volumen) {
      segs.push({ t: ', ' });
      segs.push({ t: r.volumen, i: true });
    }
    if (r.numero) segs.push({ t: `(${r.numero})` });
    if (r.paginas) segs.push({ t: `, ${r.paginas}` });
    segs.push({ t: '.' + (link ? ' ' + link : '') });
  } else if (r.tipo === 'web') {
    const autor = aut ? fin(aut) + ' ' : r.sitio ? fin(r.sitio) + ' ' : '';
    segs.push({ t: `${autor}${anio} ` });
    segs.push({ t: fin(r.titulo), i: true });
    const sitio = aut && r.sitio ? ' ' + fin(r.sitio) : '';
    segs.push({ t: `${sitio}${link ? ' ' + link : ''}` });
  } else {
    segs.push({ t: `${aut ? fin(aut) + ' ' : ''}${anio} ` });
    segs.push({ t: fin(r.titulo), i: true });
    segs.push({ t: `${r.editorial ? ' ' + fin(r.editorial) : ''}${link ? ' ' + link : ''}` });
  }
  return segs;
}

function ieeeAutores(autores: string[]): string {
  const f = (a: string) => {
    const [ap, nom] = a.split(',').map((x) => (x || '').trim());
    return nom ? `${nom} ${ap}` : ap;
  };
  const a = (autores || []).filter(Boolean).map(f);
  if (a.length === 0) return '';
  if (a.length === 1) return a[0];
  if (a.length === 2) return `${a[0]} and ${a[1]}`;
  if (a.length > 6) return `${a[0]} et al.`;
  return `${a.slice(0, -1).join(', ')}, and ${a[a.length - 1]}`;
}

function ieee(r: Referencia, n: number): Seg[] {
  const aut = ieeeAutores(r.autores);
  const link = enlace(r);
  const segs: Seg[] = [{ t: `[${n}] ${aut ? aut + ', ' : ''}` }];
  if (r.tipo === 'articulo') {
    segs.push({ t: `"${r.titulo}," ` });
    if (r.revista) segs.push({ t: r.revista, i: true });
    const partes = [
      r.volumen ? `vol. ${r.volumen}` : '',
      r.numero ? `no. ${r.numero}` : '',
      r.paginas ? `pp. ${r.paginas}` : '',
      r.anio || '',
    ].filter(Boolean);
    segs.push({ t: (r.revista ? ', ' : '') + partes.join(', ') + '.' + (link ? ' ' + link : '') });
  } else if (r.tipo === 'web') {
    segs.push({ t: `"${r.titulo}," ` });
    segs.push({ t: `${r.sitio || ''}${r.sitio ? ', ' : ''}${r.anio || ''}.${link ? ' [En linea]. Disponible: ' + link : ''}` });
  } else {
    segs.push({ t: r.titulo, i: true });
    segs.push({ t: `. ${r.editorial ? r.editorial + ', ' : ''}${r.anio || ''}.${link ? ' ' + link : ''}` });
  }
  return segs;
}

/** Orden de la lista: APA alfabetico; IEEE por numero de referencia. */
export function ordenarReferencias(refs: Referencia[], estilo: string): { r: Referencia; n: number }[] {
  const lista = refs.map((r, i) => ({ r, n: i + 1 }));
  if (estilo === 'IEEE') return lista;
  const clave = (r: Referencia) => (apellido((r.autores || [])[0] || '') || r.titulo || '').toLowerCase();
  return lista.sort((a, b) => clave(a.r).localeCompare(clave(b.r), 'es'));
}
