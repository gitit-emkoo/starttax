import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

export class PatchCardBillingProfileDto {
  /** 제안된 결제일 그대로 사용자 확인 */
  @IsOptional()
  @IsBoolean()
  confirmSuggested?: boolean;

  /** 결제일 직접 지정 (1–31). null이면 저장값 초기화 */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDayOfMonth?: number | null;
}
