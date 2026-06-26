import { IsOptional, IsString, MaxLength } from 'class-validator';

export class MarkInsuranceTotalSalaryFiledDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  receiptNumber?: string;
}
