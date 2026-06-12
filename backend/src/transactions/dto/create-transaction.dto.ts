import { TransactionSourceType } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class CreateTransactionDto {
  @IsDateString()
  transactionDate!: string;

  @IsString()
  merchantName!: string;

  @IsNumber()
  @Min(0)
  amount!: number;

  @IsOptional()
  @IsNumber()
  vatAmount?: number;

  @IsEnum(TransactionSourceType)
  sourceType!: TransactionSourceType;
}
