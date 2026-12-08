import { BadRequestException, Controller, Get, Injectable, NotFoundException, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import {
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  LineRuleType,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  TableOfContents,
  TextRun,
} from 'docx';
import Docxtemplater = require('docxtemplater');
import PizZip = require('pizzip');
import * as fs from 'fs';
import * as path from 'path';
import { AuthGuard } from './auth';
import { CaratulasService, DIR_CARATULAS } from './caratulas';
import { Referencia, ordenarReferencias, referenciaSegs, reemplazarCitas } from './citas';
import { FormatosService } from './formatos';
import { PerfilConfig, PERFIL_POR_DEFECTO, sanitizarPerfil } from './perfil';
import { insertarPortada } from './portada';
import { ProyectosService } from './proyectos';
import { verificar } from './verificador';

export const DIR_SALIDA = path.join(process.cwd(), 'outputs');
const cm = (c: number) => Math.round(c * 567);

function fechaHoy() {
  return new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
}

function estilos(p: PerfilConfig) {
  const base = { font: p.fuente, color: '000000' };
  const size = p.tamano * 2;
  return {
    default: {
      document: {
        run: { font: p.fuente, size },
        paragraph: {
          spacing: { line: Math.round(p.interlineado * 240), lineRule: LineRuleType.AUTO, after: p.interlineado >= 2 ? 0 : 120 },
        },
      },
    },
    paragraphStyles: [
      {
        id: 'Heading1',
        name: 'Heading 1',
        basedOn: 'Normal',
        next: 'Normal',
        quickFormat: true,
        run: { ...base, size, bold: true },
        paragraph: {
          alignment: p.tituloNivel1Centrado ? AlignmentType.CENTER : AlignmentType.LEFT,
          spacing: { before: 240, after: 120 },
          keepNext: true,
        },
      },
      {
        id: 'Heading2',
        name: 'Heading 2',
        basedOn: 'Normal',
        next: 'Normal',
        quickFormat: true,
        run: { ...base, size, bold: true },
        paragraph: { alignment: AlignmentType.LEFT, spacing: { before: 200, after: 100 }, keepNext: true },
      },
      {
        id: 'Heading3',
        name: 'Heading 3',
        basedOn: 'Normal',
        next: 'Normal',
        quickFormat: true,
        run: { ...base, size, bold: true, italics: true },
        paragraph: { alignment: AlignmentType.LEFT, spacing: { before: 200, after: 100 }, keepNext: true },
      },
    ],
  };
}

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];

function portadaPorDefecto(datos: Record<string, string>, tituloProyecto: string, p: PerfilConfig): Paragraph[] {
  const c = (t: string, opts: { bold?: boolean; before?: number; after?: number } = {}) =>
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: opts.before ?? 0, after: opts.after ?? 240, line: 360, lineRule: LineRuleType.AUTO },
      children: [new TextRun({ text: t, bold: opts.bold, font: p.fuente, size: p.tamano * 2 })],
    });
  const out: Paragraph[] = [];
  if (datos.institucion) out.push(c(datos.institucion, { bold: true, before: 1200, after: 600 }));
  if (datos.materia) out.push(c(datos.materia, { after: 1200 }));
  out.push(c(datos.titulo || tituloProyecto, { bold: true, before: datos.institucion ? 0 : 2400, after: 1200 }));
  if (datos.autor) out.push(c(`Autor: ${datos.autor}`));
  if (datos.docente) out.push(c(`Docente: ${datos.docente}`, { after: 1200 }));
  out.push(c(datos.fecha || fechaHoy()));
  out.push(new Paragraph({ children: [new PageBreak()] }));
  return out;
}

export async function construirCuerpo(
  proy: any,
  perfil: PerfilConfig,
  conPortadaPropia: boolean,
): Promise<Buffer> {
  const refs: Referencia[] = proy.referencias || [];
  const hijos: (Paragraph | TableOfContents)[] = [];

  if (!conPortadaPropia) hijos.push(...portadaPorDefecto(proy.datosCaratula || {}, proy.titulo, perfil));

  if (perfil.indice) {
    hijos.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 },
        children: [new TextRun({ text: 'Índice', bold: true })],
      }),
      new TableOfContents('Índice', { hyperlink: true, headingStyleRange: '1-3' }),
      new Paragraph({ children: [new PageBreak()] }),
    );
  }

  for (const s of proy.secciones || []) {
    const nivel = Math.min(3, Math.max(1, s.nivel || 1));
    if ((s.titulo || '').trim()) hijos.push(new Paragraph({ heading: HEADINGS[nivel - 1], children: [new TextRun(s.titulo.trim())] }));
    const { texto } = reemplazarCitas(s.texto || '', refs, perfil.estiloCitas);
    for (const parrafo of texto.split(/\n+/).map((x) => x.trim()).filter(Boolean)) {
      hijos.push(
        new Paragraph({
          alignment: perfil.justificado ? AlignmentType.JUSTIFIED : AlignmentType.LEFT,
          indent: perfil.sangriaCm > 0 ? { firstLine: cm(perfil.sangriaCm) } : undefined,
          children: [new TextRun(parrafo)],
        }),
      );
    }
  }

  if (refs.length > 0) {
    hijos.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun('Referencias')] }));
    for (const { r, n } of ordenarReferencias(refs, perfil.estiloCitas)) {
      hijos.push(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          indent: { left: 720, hanging: 720 },
          children: referenciaSegs(r, perfil.estiloCitas, n).map((sg) => new TextRun({ text: sg.t, italics: !!sg.i })),
        }),
      );
    }
  }

  const numero = new Paragraph({
    alignment: perfil.numeracion === 'abajo-centro' ? AlignmentType.CENTER : AlignmentType.RIGHT,
    children: [new TextRun({ children: [PageNumber.CURRENT] })],
  });

  const doc = new Document({
    creator: 'FormatIA',
    title: proy.titulo,
    features: { updateFields: true },
    styles: estilos(perfil) as any,
    sections: [
      {
        properties: {
          page: { margin: { top: cm(perfil.margenesCm), right: cm(perfil.margenesCm), bottom: cm(perfil.margenesCm), left: cm(perfil.margenesCm) } },
        },
        headers: perfil.numeracion === 'arriba-derecha' ? { default: new Header({ children: [numero] }) } : undefined,
        footers: perfil.numeracion === 'abajo-centro' ? { default: new Footer({ children: [numero] }) } : undefined,
        children: hijos,
      },
    ],
  });
  return Packer.toBuffer(doc);
}

function rellenarPlantilla(buf: Buffer, datos: Record<string, string>): Buffer {
  try {
    const zip = new PizZip(buf);
    const d = new Docxtemplater(zip, {
      delimiters: { start: '{{', end: '}}' },
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => '',
    });
    d.render(datos);
    return d.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });
  } catch (e: any) {
    throw new BadRequestException('No se pudo rellenar la caratula. Revisa que los marcadores {{campo}} esten bien escritos.');
  }
}

@Injectable()
export class DocumentosService {
  constructor(
    private proyectos: ProyectosService,
    private formatos: FormatosService,
    private caratulas: CaratulasService,
  ) {
    fs.mkdirSync(DIR_SALIDA, { recursive: true });
  }

  async perfilDe(proy: any, uid: string): Promise<PerfilConfig> {
    if (!proy.formatoId) return PERFIL_POR_DEFECTO;
    try {
      const f = await this.formatos.obtenerVisible(proy.formatoId, uid);
      return sanitizarPerfil(f.config);
    } catch {
      return PERFIL_POR_DEFECTO;
    }
  }

  async caratulaDe(proy: any, uid: string) {
    if (!proy.caratulaId) return null;
    try {
      return await this.caratulas.obtener(proy.caratulaId, uid);
    } catch {
      return null;
    }
  }

  async verificar(id: string, uid: string) {
    const proy = await this.proyectos.obtener(id, uid);
    const perfil = await this.perfilDe(proy, uid);
    const car = await this.caratulaDe(proy, uid);
    const res = verificar(proy, perfil, car ? car.campos : null);
    await this.proyectos.revisiones.create({ usuarioId: uid, proyectoId: id, tipo: 'verificacion', resultado: res });
    return res;
  }

  async generar(id: string, uid: string) {
    const proy = await this.proyectos.obtener(id, uid);
    const perfil = await this.perfilDe(proy, uid);
    const car = await this.caratulaDe(proy, uid);
    let aviso: string | undefined;
    let salida: Buffer;

    if (car && fs.existsSync(path.join(DIR_CARATULAS, car.archivo))) {
      const datos: Record<string, string> = { titulo: proy.titulo, fecha: fechaHoy(), ...(proy.datosCaratula || {}) };
      for (const k of Object.keys(datos)) if (!String(datos[k] || '').trim()) delete datos[k];
      if (!datos.titulo) datos.titulo = proy.titulo;
      if (!datos.fecha) datos.fecha = fechaHoy();
      const portada = rellenarPlantilla(fs.readFileSync(path.join(DIR_CARATULAS, car.archivo)), datos);
      const cuerpo = await construirCuerpo(proy, perfil, true);
      try {
        salida = insertarPortada(cuerpo, portada);
      } catch {
        salida = cuerpo;
        aviso = 'No se pudo unir la caratula con el documento; se genero solo el cuerpo.';
      }
    } else {
      salida = await construirCuerpo(proy, perfil, false);
    }

    const slug = proy.titulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40) || 'documento';
    const archivo = `${uid}__${id}__${Date.now()}.docx`;
    fs.writeFileSync(path.join(DIR_SALIDA, archivo), salida);
    const nombre = `${slug}.docx`;
    await this.proyectos.revisiones.create({
      usuarioId: uid,
      proyectoId: id,
      tipo: 'generacion',
      resultado: { archivo, nombre, perfil: perfil.estiloCitas, conCaratulaPropia: !!car, aviso },
    });
    return { archivo, nombre, aviso };
  }
}

@UseGuards(AuthGuard)
@Controller('documentos')
export class DocumentosController {
  constructor(private s: DocumentosService) {}

  @Get('verificar/:id')
  verificar(@Req() req: any, @Param('id') id: string) {
    return this.s.verificar(id, req.user.id);
  }

  @Post('generar/:id')
  generar(@Req() req: any, @Param('id') id: string) {
    return this.s.generar(id, req.user.id);
  }

  @Get('descargar/:archivo')
  descargar(@Req() req: any, @Param('archivo') archivo: string, @Res() res: any) {
    if (!/^[\w-]+\.docx$/.test(archivo) || !archivo.startsWith(`${req.user.id}__`)) throw new NotFoundException('Archivo no encontrado');
    const ruta = path.join(DIR_SALIDA, archivo);
    if (!fs.existsSync(ruta)) throw new NotFoundException('Archivo no encontrado');
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="documento.docx"`,
    });
    res.send(fs.readFileSync(ruta));
  }
}
