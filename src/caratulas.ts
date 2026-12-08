import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectModel } from '@nestjs/mongoose';
import { Document, Packer, Paragraph, TextRun, AlignmentType } from 'docx';
import * as fs from 'fs';
import { memoryStorage } from 'multer';
import { Model } from 'mongoose';
import * as path from 'path';
import PizZip = require('pizzip');
import { randomUUID } from 'crypto';
import { AuthGuard } from './auth';
import { exigirId } from './common';
import { Caratula } from './schemas';

export const DIR_CARATULAS = path.join(process.cwd(), 'uploads', 'caratulas');

/** Detecta los marcadores {{campo}} dentro de un .docx */
export function detectarCampos(buf: Buffer): string[] {
  const zip = new PizZip(buf);
  const archivo = zip.file('word/document.xml');
  if (!archivo) throw new BadRequestException('El archivo no parece un documento Word valido');
  const texto = archivo.asText().replace(/<[^>]+>/g, '');
  const campos = new Set<string>();
  for (const m of texto.matchAll(/\{\{\s*(\w+)\s*\}\}/g)) campos.add(m[1]);
  return [...campos];
}

@Injectable()
export class CaratulasService {
  constructor(@InjectModel(Caratula.name) public model: Model<Caratula>) {
    fs.mkdirSync(DIR_CARATULAS, { recursive: true });
  }

  async obtener(id: string, uid: string) {
    const c = await this.model.findById(exigirId(id));
    if (!c || c.usuarioId !== uid) throw new NotFoundException('Caratula no encontrada');
    return c;
  }
}

@UseGuards(AuthGuard)
@Controller('caratulas')
export class CaratulasController {
  constructor(private s: CaratulasService) {}

  @Get()
  listar(@Req() req: any) {
    return this.s.model.find({ usuarioId: req.user.id }).sort({ createdAt: -1 });
  }

  // Descarga una plantilla de ejemplo con marcadores para que el usuario la modifique en Word
  @Get('ejemplo')
  async ejemplo(@Res() res: any) {
    const centro = (t: string, bold = false, size = 28, despues = 300) =>
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: despues },
        children: [new TextRun({ text: t, bold, size, font: 'Times New Roman' })],
      });
    const doc = new Document({
      sections: [
        {
          children: [
            centro('{{institucion}}', true, 32, 1200),
            centro('{{materia}}', false, 28, 1200),
            centro('{{titulo}}', true, 40, 1200),
            centro('Autor: {{autor}}', false, 26, 200),
            centro('Docente: {{docente}}', false, 26, 1200),
            centro('{{fecha}}', false, 26, 200),
          ],
        },
      ],
    });
    const buf = await Packer.toBuffer(doc);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': 'attachment; filename="caratula_ejemplo.docx"',
    });
    res.send(buf);
  }

  @Post()
  @UseInterceptors(FileInterceptor('archivo', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  async subir(@Req() req: any, @UploadedFile() file: Express.Multer.File, @Body() b: any) {
    if (!file) throw new BadRequestException('Falta el archivo .docx');
    if (!/\.docx$/i.test(file.originalname)) throw new BadRequestException('Solo se aceptan archivos .docx');
    const campos = detectarCampos(file.buffer);
    if (campos.length === 0) {
      throw new BadRequestException(
        'No se encontraron marcadores. Escribe en tu caratula cosas como {{titulo}}, {{autor}}, {{docente}}',
      );
    }
    const nombreArchivo = `${randomUUID()}.docx`;
    fs.writeFileSync(path.join(DIR_CARATULAS, nombreArchivo), file.buffer);
    const nombre = (b?.nombre || file.originalname.replace(/\.docx$/i, '')).trim();
    return this.s.model.create({ usuarioId: req.user.id, nombre, archivo: nombreArchivo, campos });
  }

  @Delete(':id')
  async borrar(@Req() req: any, @Param('id') id: string) {
    const c = await this.s.obtener(id, req.user.id);
    fs.rmSync(path.join(DIR_CARATULAS, c.archivo), { force: true });
    await c.deleteOne();
    return { ok: true };
  }
}
