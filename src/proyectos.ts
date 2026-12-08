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
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuthGuard } from './auth';
import { exigirId } from './common';
import { Proyecto, Revision } from './schemas';

const str = (v: any, max = 20000) => String(v ?? '').slice(0, max);

function limpiarSecciones(a: any): any[] {
  if (!Array.isArray(a)) throw new BadRequestException('secciones debe ser una lista');
  return a.slice(0, 80).map((s) => ({
    titulo: str(s?.titulo, 200).trim(),
    nivel: Math.min(3, Math.max(1, parseInt(s?.nivel, 10) || 1)),
    texto: str(s?.texto, 60000),
  }));
}

function limpiarReferencias(a: any): any[] {
  if (!Array.isArray(a)) throw new BadRequestException('referencias debe ser una lista');
  return a.slice(0, 200).map((r) => ({
    tipo: ['libro', 'articulo', 'web'].includes(r?.tipo) ? r.tipo : 'libro',
    autores: Array.isArray(r?.autores) ? r.autores.map((x: any) => str(x, 120).trim()).filter(Boolean).slice(0, 25) : [],
    anio: str(r?.anio, 12).trim(),
    titulo: str(r?.titulo, 400).trim(),
    editorial: str(r?.editorial, 200).trim(),
    revista: str(r?.revista, 200).trim(),
    volumen: str(r?.volumen, 20).trim(),
    numero: str(r?.numero, 20).trim(),
    paginas: str(r?.paginas, 30).trim(),
    sitio: str(r?.sitio, 200).trim(),
    url: str(r?.url, 500).trim(),
    doi: str(r?.doi, 200).trim(),
  }));
}

@Injectable()
export class ProyectosService {
  constructor(
    @InjectModel(Proyecto.name) public model: Model<Proyecto>,
    @InjectModel(Revision.name) public revisiones: Model<Revision>,
  ) {}

  async obtener(id: string, uid: string) {
    const p = await this.model.findById(exigirId(id));
    if (!p || p.usuarioId !== uid) throw new NotFoundException('Proyecto no encontrado');
    return p;
  }
}

@UseGuards(AuthGuard)
@Controller('proyectos')
export class ProyectosController {
  constructor(private s: ProyectosService) {}

  @Get()
  listar(@Req() req: any) {
    return this.s.model
      .find({ usuarioId: req.user.id })
      .select('titulo updatedAt formatoId caratulaId')
      .sort({ updatedAt: -1 });
  }

  @Post()
  crear(@Req() req: any, @Body() b: any) {
    const titulo = str(b?.titulo, 200).trim();
    if (!titulo) throw new BadRequestException('El proyecto necesita un titulo');
    return this.s.model.create({
      usuarioId: req.user.id,
      titulo,
      secciones: [{ titulo: 'Introduccion', nivel: 1, texto: '' }],
      datosCaratula: { titulo },
    });
  }

  @Get(':id')
  obtener(@Req() req: any, @Param('id') id: string) {
    return this.s.obtener(id, req.user.id);
  }

  @Put(':id')
  async guardar(@Req() req: any, @Param('id') id: string, @Body() b: any) {
    const p = await this.s.obtener(id, req.user.id);
    if (b?.titulo !== undefined) {
      const t = str(b.titulo, 200).trim();
      if (!t) throw new BadRequestException('El titulo no puede estar vacio');
      p.titulo = t;
    }
    if (b?.secciones !== undefined) p.secciones = limpiarSecciones(b.secciones);
    if (b?.referencias !== undefined) p.referencias = limpiarReferencias(b.referencias);
    if (b?.formatoId !== undefined) p.formatoId = b.formatoId || null;
    if (b?.caratulaId !== undefined) p.caratulaId = b.caratulaId || null;
    if (b?.datosCaratula !== undefined && typeof b.datosCaratula === 'object') {
      const d: Record<string, string> = {};
      for (const [k, v] of Object.entries(b.datosCaratula)) if (/^\w{1,40}$/.test(k)) d[k] = str(v, 300);
      p.datosCaratula = d;
      p.markModified('datosCaratula');
    }
    p.markModified('secciones');
    p.markModified('referencias');
    return p.save();
  }

  @Delete(':id')
  async borrar(@Req() req: any, @Param('id') id: string) {
    const p = await this.s.obtener(id, req.user.id);
    await this.s.revisiones.deleteMany({ proyectoId: String(p._id) });
    await p.deleteOne();
    return { ok: true };
  }

  @Get(':id/historial')
  async historial(@Req() req: any, @Param('id') id: string) {
    await this.s.obtener(id, req.user.id);
    return this.s.revisiones.find({ proyectoId: id }).sort({ createdAt: -1 }).limit(50);
  }
}
