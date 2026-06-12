import { InsuranceEnrolled } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class UpdateEmployeeDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  baseSalary?: number;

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

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /** YYYY-MM-DD — 퇴사일 (A02 중도퇴사·해당 귀속월 스냅샷 포함) */
  @IsOptional()
  @IsDateString()
  terminatedAt?: string | null;
}
