import { IsOptional, IsString } from 'class-validator';

export class CreateCorporationDto {
  @IsString()
  name!: string;

  @IsString()
  localTaxSigungu!: string;

  @IsOptional()
  @IsString()
  businessNumber?: string;

  @IsOptional()
  @IsString()
  representativeName?: string;
}
