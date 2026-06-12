import { IsOptional, IsString } from 'class-validator';

export class ConfirmTransactionDto {
  @IsOptional()
  @IsString()
  selectedAnswer?: string;
}
