import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { PerfilConfig } from './perfil';

@Schema({ timestamps: true })
export class User {
  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true }) email: string;
  @Prop({ type: String, required: true, trim: true }) nombre: string;
  @Prop({ type: String, required: true }) passwordHash: string;
}
export const UserSchema = SchemaFactory.createForClass(User);

@Schema({ timestamps: true })
export class Formato {
  @Prop({ type: String, default: null }) usuarioId: string | null; // null = predefinido
  @Prop({ type: String, required: true, trim: true }) nombre: string;
  @Prop({ type: Boolean, default: false }) predefinido: boolean;
  @Prop({ type: Object, required: true }) config: PerfilConfig;
}
export const FormatoSchema = SchemaFactory.createForClass(Formato);

@Schema({ timestamps: true })
export class Caratula {
  @Prop({ type: String, required: true }) usuarioId: string;
  @Prop({ type: String, required: true, trim: true }) nombre: string;
  @Prop({ type: String, required: true }) archivo: string; // nombre del archivo en disco
  @Prop({ type: [String], default: [] }) campos: string[]; // marcadores {{campo}} detectados
}
export const CaratulaSchema = SchemaFactory.createForClass(Caratula);

@Schema({ timestamps: true })
export class Proyecto {
  @Prop({ type: String, required: true }) usuarioId: string;
  @Prop({ type: String, required: true, trim: true }) titulo: string;
  @Prop({ type: [Object], default: [] }) secciones: { titulo: string; nivel: number; texto: string }[];
  @Prop({ type: String, default: null }) formatoId: string | null;
  @Prop({ type: String, default: null }) caratulaId: string | null;
  @Prop({ type: Object, default: {} }) datosCaratula: Record<string, string>;
  @Prop({ type: [Object], default: [] }) referencias: any[];
}
export const ProyectoSchema = SchemaFactory.createForClass(Proyecto);

@Schema({ timestamps: true })
export class Revision {
  @Prop({ type: String, required: true }) usuarioId: string;
  @Prop({ type: String, required: true }) proyectoId: string;
  @Prop({ type: String, required: true }) tipo: 'generacion' | 'verificacion' | 'ia';
  @Prop({ type: String, default: '' }) proveedor: string;
  @Prop({ type: Object, default: {} }) resultado: any;
}
export const RevisionSchema = SchemaFactory.createForClass(Revision);
