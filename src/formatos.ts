import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  OnModuleInit,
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
import { PREDEFINIDOS, sanitizarPerfil } from './perfil';
import { Formato } from './schemas';

@Injectable()
export class FormatosService implements OnModuleInit {
  constructor(@InjectModel(Formato.name) public model: Model<Formato>) {}

  // Crea los formatos predefinidos la primera vez que arranca el servidor
  async onModuleInit() {
    for (const p of PREDEFINIDOS) {
      const existe = await this.model.findOne({ predefinido: true, nombre: p.nombre });
      if (!existe) await this.model.create({ usuarioId: null, predefinido: true, nombre: p.nombre, config: p.config });
    }
  }

  listar(uid: string) {
    return this.model.find({ $or: [{ predefinido: true }, { usuarioId: uid }] }).sort({ predefinido: -1, nombre: 1 });
  }

  async obtenerVisible(id: string, uid: string) {
    const f = await this.model.findById(exigirId(id));
    if (!f || (!f.predefinido && f.usuarioId !== uid)) throw new NotFoundException('Formato no encontrado');
    return f;
  }
}

@UseGuards(AuthGuard)
@Controller('formatos')
export class FormatosController {
  constructor(private s: FormatosService) {}

  @Get()
  listar(@Req() req: any) {
    return this.s.listar(req.user.id);
  }

  @Post()
  crear(@Req() req: any, @Body() b: any) {
    const nombre = (b?.nombre || '').trim();
    if (!nombre) throw new BadRequestException('El formato necesita un nombre');
    return this.s.model.create({ usuarioId: req.user.id, nombre, predefinido: false, config: sanitizarPerfil(b?.config) });
  }

  @Put(':id')
  async editar(@Req() req: any, @Param('id') id: string, @Body() b: any) {
    const f = await this.s.obtenerVisible(id, req.user.id);
    if (f.predefinido) throw new ForbiddenException('Los formatos predefinidos no se editan; duplicalos primero');
    if (b?.nombre) f.nombre = String(b.nombre).trim();
    if (b?.config) f.config = sanitizarPerfil(b.config);
    f.markModified('config');
    return f.save();
  }

  @Post(':id/duplicar')
  async duplicar(@Req() req: any, @Param('id') id: string) {
    const f = await this.s.obtenerVisible(id, req.user.id);
    return this.s.model.create({ usuarioId: req.user.id, nombre: `${f.nombre} (copia)`, predefinido: false, config: f.config });
  }

  @Delete(':id')
  async borrar(@Req() req: any, @Param('id') id: string) {
    const f = await this.s.obtenerVisible(id, req.user.id);
    if (f.predefinido) throw new ForbiddenException('No se pueden borrar los formatos predefinidos');
    await f.deleteOne();
    return { ok: true };
  }
}
