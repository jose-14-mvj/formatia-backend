import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { Controller, Get } from '@nestjs/common';
import { AuthController, AuthGuard, AuthService } from './auth';
import { CaratulasController, CaratulasService } from './caratulas';
import { DocumentosController, DocumentosService } from './documentos';
import { FormatosController, FormatosService } from './formatos';
import { IaController, IaService } from './ia';
import { ProyectosController, ProyectosService } from './proyectos';
import {
  Caratula,
  CaratulaSchema,
  Formato,
  FormatoSchema,
  Proyecto,
  ProyectoSchema,
  Revision,
  RevisionSchema,
  User,
  UserSchema,
} from './schemas';

@Controller('health')
class HealthController {
  @Get()
  ok() {
    return { ok: true, servicio: 'FormatIA' };
  }
}

@Module({
  imports: [
    MongooseModule.forRoot(process.env.MONGO_URI || 'mongodb://localhost:27017/formatia'),
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Formato.name, schema: FormatoSchema },
      { name: Caratula.name, schema: CaratulaSchema },
      { name: Proyecto.name, schema: ProyectoSchema },
      { name: Revision.name, schema: RevisionSchema },
    ]),
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET || 'cambia_esto',
      signOptions: { expiresIn: '7d' },
    }),
  ],
  controllers: [
    HealthController,
    AuthController,
    FormatosController,
    ProyectosController,
    CaratulasController,
    DocumentosController,
    IaController,
  ],
  providers: [AuthGuard, AuthService, FormatosService, ProyectosService, CaratulasService, DocumentosService, IaService],
})
export class AppModule {}
