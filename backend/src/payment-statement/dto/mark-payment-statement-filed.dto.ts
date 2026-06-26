import { IsOptional, IsString, MinLength } from 'class-validator';

export class MarkPaymentStatementFiledDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  receiptNumber?: string;
}
