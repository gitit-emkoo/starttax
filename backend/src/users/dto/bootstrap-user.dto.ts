import { IsOptional, IsString, MaxLength } from 'class-validator';

export class BootstrapUserDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;
}
