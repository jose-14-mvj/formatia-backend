import { NotFoundException } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';

export function exigirId(id: string) {
  if (!isValidObjectId(id)) throw new NotFoundException('Recurso no encontrado');
  return id;
}
