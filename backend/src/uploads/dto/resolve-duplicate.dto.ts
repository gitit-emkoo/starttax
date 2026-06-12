import { DuplicateResolution } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class ResolveDuplicateDto {
  @IsEnum(DuplicateResolution)
  resolution!: DuplicateResolution;
}
