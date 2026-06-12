import { Type } from 'class-transformer';
import { IsBoolean, IsInt, Max, Min } from 'class-validator';

export class InsurancePreviewDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  year!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  baseSalary!: number;

  @Type(() => Boolean)
  @IsBoolean()
  insuranceApplied!: boolean;

  @Type(() => Boolean)
  @IsBoolean()
  isRepresentative!: boolean;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  defaultNonTaxableMeal = 0;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  dependentFamilyCount = 1;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  childrenUnder20Count = 0;
}
