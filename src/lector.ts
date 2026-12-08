import { BadRequestException } from '@nestjs/common';
import PizZip = require('pizzip');

/** Un parrafo del Word. nivel 0 = texto normal; 1, 2 o 3 = titulo. */
export interface Parrafo {
  texto: string;
  nivel: number;
}

export interface Seccion {
  titulo: string;
  nivel: number;
  texto: string;
}

function decodificar(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

/** Mapa estilo -> { nombre, nivel de esquema } leido de word/styles.xml */
function leerEstilos(zip: PizZip): Map<string, { nombre: string; esquema: number | null }> {
  const mapa = new Map<string, { nombre: string; esquema: number | null }>();
  const f = zip.file('word/styles.xml');
  if (!f) return mapa;
  const xml = f.asText();
  for (const m of xml.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g)) {
    const nombre = /<w:name w:val="([^"]*)"/.exec(m[2])?.[1] ?? '';
    const esq = /<w:outlineLvl w:val="(\d)"/.exec(m[2]);
    mapa.set(m[1], { nombre: decodificar(nombre), esquema: esq ? parseInt(esq[1], 10) : null });
  }
  return mapa;
}

function nivelDeTitulo(nombre: string, esquema: number | null, esquemaParrafo: number | null): number {
  const m = /^(?:heading|t.{0,2}tulo)\s*(\d)$/i.exec(nombre.trim());
  if (m) return Math.min(3, Math.max(1, parseInt(m[1], 10)));
  const e = esquemaParrafo ?? esquema;
  if (e !== null && e <= 8) return Math.min(3, e + 1);
  return 0;
}

/** Lee el cuerpo de un .docx y devuelve sus parrafos con el nivel de titulo si lo tienen. */
export function leerDocx(buf: Buffer): Parrafo[] {
  let zip: PizZip;
  try {
    zip = new PizZip(buf);
  } catch {
    throw new BadRequestException('El archivo no parece un documento Word valido');
  }
  const doc = zip.file('word/document.xml');
  if (!doc) throw new BadRequestException('El archivo no parece un documento Word valido');
  const estilos = leerEstilos(zip);
  const xml = doc.asText();
  const salida: Parrafo[] = [];

  for (const pm of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const p = pm[0];
    const idEstilo = /<w:pStyle w:val="([^"]+)"/.exec(p)?.[1] ?? '';
    const est = estilos.get(idEstilo);
    const nombre = est?.nombre ?? idEstilo;

    // Saltar el indice automatico (TOC / TDC)
    if (/^(toc|tdc|table of contents|contenido|indice|ndice)\b/i.test(nombre) || /^(toc|tdc)\d/i.test(idEstilo)) continue;

    let texto = '';
    for (const t of p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g)) {
      texto += t[1] !== undefined ? decodificar(t[1]) : ' ';
    }
    texto = texto.replace(/[ \t]+/g, ' ').trim();
    if (!texto) continue;

    const esqP = /<w:outlineLvl w:val="(\d)"/.exec(p);
    const nivel = nivelDeTitulo(nombre, est?.esquema ?? null, esqP ? parseInt(esqP[1], 10) : null);
    // Un "titulo" muy largo es en realidad un parrafo con estilo mal usado
    if (nivel > 0 && texto.length > 150) {
      salida.push({ texto, nivel: 0 });
      continue;
    }
    const esLista = /<w:numPr>/.test(p);
    salida.push({ texto: nivel === 0 && esLista ? `• ${texto}` : texto, nivel });
  }
  return salida;
}

/**
 * Si el documento usa estilos de titulo (al menos 2), arma las secciones directamente,
 * sin IA y sin tocar ni una palabra. Si no, devuelve null y el texto plano para que la IA lo divida.
 */
export function dividirPorTitulos(ps: Parrafo[]): { secciones: Seccion[]; aviso: string } | null {
  const titulos = ps.filter((p) => p.nivel > 0).length;
  if (titulos < 2) return null;

  const secciones: Seccion[] = [];
  let actual: Seccion | null = null;
  let previo: string[] = [];

  for (const p of ps) {
    if (p.nivel > 0) {
      actual = { titulo: p.texto.slice(0, 200), nivel: p.nivel, texto: '' };
      secciones.push(actual);
    } else if (actual) {
      actual.texto += (actual.texto ? '\n' : '') + p.texto;
    } else {
      previo.push(p.texto);
    }
  }

  const avisos: string[] = [];
  const textoPrevio = previo.join('\n');
  if (textoPrevio.length >= 300) {
    secciones.unshift({ titulo: 'Texto inicial', nivel: 1, texto: textoPrevio });
  } else if (textoPrevio.length > 0) {
    avisos.push('Se omitio el texto de la portada; usa la pestana Portada para recrearla.');
  }
  if (secciones.some((s) => /^(referencias|bibliograf)/i.test(s.titulo))) {
    avisos.push('Hay una seccion de referencias: pasala a la pestana Referencias para que se ordene sola.');
  }
  return { secciones: secciones.slice(0, 60), aviso: avisos.join(' ') };
}

/** Texto plano del documento, para que la IA lo divida cuando no hay titulos con estilo. */
export function textoPlano(ps: Parrafo[]): string {
  return ps.map((p) => p.texto).join('\n');
}
