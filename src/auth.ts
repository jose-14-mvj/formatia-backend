import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { Model } from 'mongoose';
import { User } from './schemas';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwt: JwtService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const h: string = req.headers['authorization'] || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : '';
    if (!token) throw new UnauthorizedException('Debes iniciar sesion');
    try {
      const p = await this.jwt.verifyAsync(token);
      req.user = { id: p.sub, email: p.email };
      return true;
    } catch {
      throw new UnauthorizedException('Sesion vencida, inicia sesion de nuevo');
    }
  }
}

@Injectable()
export class AuthService {
  constructor(@InjectModel(User.name) private users: Model<User>, private jwt: JwtService) {}

  private async firmar(u: any) {
    const token = await this.jwt.signAsync({ sub: String(u._id), email: u.email });
    return { token, usuario: { id: String(u._id), email: u.email, nombre: u.nombre } };
  }

  async registrar(nombre: string, email: string, password: string) {
    nombre = (nombre || '').trim();
    email = (email || '').trim().toLowerCase();
    if (nombre.length < 2) throw new BadRequestException('El nombre debe tener al menos 2 caracteres');
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new BadRequestException('Correo no valido');
    if ((password || '').length < 6) throw new BadRequestException('La contrasena debe tener al menos 6 caracteres');
    if (await this.users.findOne({ email })) throw new BadRequestException('Ese correo ya esta registrado');
    const u = await this.users.create({ nombre, email, passwordHash: await bcrypt.hash(password, 10) });
    return this.firmar(u);
  }

  async entrar(email: string, password: string) {
    const u = await this.users.findOne({ email: (email || '').trim().toLowerCase() });
    if (!u || !(await bcrypt.compare(password || '', u.passwordHash))) {
      throw new UnauthorizedException('Correo o contrasena incorrectos');
    }
    return this.firmar(u);
  }
}

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Post('register')
  register(@Body() b: any) {
    return this.auth.registrar(b?.nombre, b?.email, b?.password);
  }

  @Post('login')
  login(@Body() b: any) {
    return this.auth.entrar(b?.email, b?.password);
  }

  @UseGuards(AuthGuard)
  @Get('me')
  me(@Req() req: any) {
    return req.user;
  }
}
