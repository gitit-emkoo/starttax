import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export class UpsertPaymentStatementLineDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  paymentYear!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  paymentMonth!: number;

  @IsString()
  @MinLength(1)
  payeeName!: string;

  @IsOptional()
  @IsString()
  businessRegistrationNumber?: string;

  @IsDateString()
  paymentDate!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  grossAmount!: number;

  @IsOptional()
  @IsString()
  sourceTransactionId?: string;
}
