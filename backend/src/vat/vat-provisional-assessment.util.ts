import { HttpStatus } from '@nestjs/common';
import { VatFilingKind, VatFilingStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { isFinalKind } from './vat-filing-period.util';

export function normalizeProvisionalAssessmentTax(amount: unknown): number {
  const value = Math.round(Number(amount));
  if (!Number.isFinite(value) || value < 0) {
    throw new AppException(
      ErrorCodes.VALIDATION_ERROR,
      '예정고지세액은 0원 이상의 숫자로 입력해 주세요.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
  return value;
}

export function assertCanUpdateProvisionalAssessmentTax(input: {
  kind: VatFilingKind;
  status: VatFilingStatus;
  preparedAt: Date | null;
}): void {
  if (!isFinalKind(input.kind)) {
    throw new AppException(
      ErrorCodes.VALIDATION_ERROR,
      '예정고지세액은 1~6월·7~12월 확정 신고에서만 입력할 수 있습니다.',
      HttpStatus.UNPROCESSABLE_ENTITY,
      { kind: input.kind },
    );
  }

  if (input.status === VatFilingStatus.FILED) {
    throw new AppException(
      ErrorCodes.VAT_ALREADY_FILED,
      '이미 신고 완료된 부가세 건은 예정고지세액을 변경할 수 없습니다.',
      HttpStatus.CONFLICT,
    );
  }

  if (input.preparedAt == null) {
    throw new AppException(
      ErrorCodes.VALIDATION_ERROR,
      '신고값 집계(prepare) 후 예정고지세액을 입력할 수 있습니다.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
}
