import { InsuranceEnrolled } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class CreateEmployeeDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  residentType?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  salary?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  defaultNonTaxableMeal?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(11)
  dependentFamilyCount?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(11)
  childrenUnder20Count?: number;

  @IsOptional()
  @IsBoolean()
  insuranceApplied?: boolean;

  @IsOptional()
  @IsEnum(InsuranceEnrolled)
  insuranceEnrolled?: InsuranceEnrolled;
}
