import { PayrollPaymentStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class PayrollMonthlyLineDto {
  @IsString()
  employeeId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  grossSalary!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  nonTaxableAmount!: number;

  @IsEnum(PayrollPaymentStatus)
  paymentStatus!: PayrollPaymentStatus;

  @IsOptional()
  @IsISO8601({ strict: true })
  paymentDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  withholdingTax?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  localTax?: number;

  @IsOptional()
  @IsBoolean()
  isTaxOverridden?: boolean;

  @IsOptional()
  @IsBoolean()
  resetTaxOverride?: boolean;

  /** docs/24 — override 해제·재계산 (`resetTaxOverride` 와 동일) */
  @IsOptional()
  @IsBoolean()
  recalculate?: boolean;

  /** docs/24 — true 이면 Employee 기본값도 동시 갱신 */
  @IsOptional()
  @IsBoolean()
  updateMaster?: boolean;

  @IsOptional()
  @IsBoolean()
  isInsuranceOverridden?: boolean;

  @IsOptional()
  @IsBoolean()
  resetInsuranceOverride?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  nationalPensionEmployee?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  healthInsuranceEmployee?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  longTermCareEmployee?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  employmentInsuranceEmployee?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  nationalPensionEmployer?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  healthInsuranceEmployer?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  longTermCareEmployer?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  employmentInsuranceEmployer?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  workersCompEmployer?: number;
}

export class PutPayrollMonthlyDto {
  @Type(() => Number)
  @IsInt()
  year!: number;

  @Type(() => Number)
  @IsInt()
  month!: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PayrollMonthlyLineDto)
  lines!: PayrollMonthlyLineDto[];
}
