import { IsBoolean, IsOptional } from 'class-validator';

export class ConfirmCardSettlementDto {
  @IsOptional()
  @IsBoolean()
  acceptSuggestion?: boolean;
}
