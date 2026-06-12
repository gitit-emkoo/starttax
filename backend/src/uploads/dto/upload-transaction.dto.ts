import { TaxInvoiceDirection, UploadType } from '@prisma/client';
import { IsEnum, IsNotEmpty, IsOptional, IsString, ValidateIf } from 'class-validator';

export class UploadTransactionDto {
  @IsEnum(UploadType, {
    message: 'upload_type은 CARD_CSV, BANK_CSV 등 지원 값이어야 합니다.',
  })
  upload_type!: UploadType;

  @ValidateIf((o: UploadTransactionDto) => o.upload_type === UploadType.BANK_CSV)
  @IsString()
  @IsNotEmpty({ message: '통장 업로드 시 corporation_bank_account_id가 필요합니다.' })
  corporation_bank_account_id?: string;

  /** CREDIT 카드 2장 이상일 때 CARD_CSV 업로드 대상 카드 지정 */
  @ValidateIf((o: UploadTransactionDto) => o.upload_type === UploadType.CARD_CSV)
  @IsOptional()
  @IsString()
  corporation_payment_card_id?: string;

  /** HOMETAX_EXCEL / TAX_INVOICE — 매입(PURCHASE) vs 매출(SALES) 레일 */
  @ValidateIf(
    (o: UploadTransactionDto) =>
      o.upload_type === UploadType.HOMETAX_EXCEL ||
      o.upload_type === UploadType.TAX_INVOICE,
  )
  @IsOptional()
  @IsEnum(TaxInvoiceDirection, {
    message: 'tax_invoice_direction은 PURCHASE 또는 SALES 여야 합니다.',
  })
  tax_invoice_direction?: TaxInvoiceDirection;
}
