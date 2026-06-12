import { IsOptional, IsString } from 'class-validator';
import { MonthQueryDto } from './month-query.dto';

export class ExpenseByAccountQueryDto extends MonthQueryDto {
  @IsOptional()
  @IsString()
  accountTitle?: string;
}
