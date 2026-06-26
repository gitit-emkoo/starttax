import { HttpStatus } from '@nestjs/common';
import { VatFilingKind, VatFilingStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import type { VatAggregationAmounts } from './vat-aggregation.types';
import { isFinalKind } from './vat-filing-period.util';

export type OtherSalesAmounts = {
  supplyAmount: number;
  vatAmount: number;
};

export function normalizeOtherSalesAmounts(input: {
  supplyAmount: unknown;
  vatAmount: unknown;
}): OtherSalesAmounts {
  const supplyAmount = Math.round(Number(input.supplyAmount));
  const vatAmount = Math.round(Number(input.vatAmount));

  if (!Number.isFinite(supplyAmount) || supplyAmount < 0) {
    throw new AppException(
      ErrorCodes.VALIDATION_ERROR,
      '기타매출 공급가액은 0원 이상의 숫자로 입력해 주세요.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }

  if (!Number.isFinite(vatAmount) || vatAmount < 0) {
    throw new AppException(
      ErrorCodes.VALIDATION_ERROR,
      '기타매출 세액은 0원 이상의 숫자로 입력해 주세요.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }

  if (supplyAmount === 0 && vatAmount === 0) {
    return { supplyAmount: 0, vatAmount: 0 };
  }

  if (supplyAmount === 0 || vatAmount === 0) {
    throw new AppException(
      ErrorCodes.VALIDATION_ERROR,
      '기타매출은 공급가액·세액을 함께 입력해 주세요. 없으면 둘 다 0입니다.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }

  return { supplyAmount, vatAmount };
}

export function assertCanUpdateOtherSales(input: {
  kind: VatFilingKind;
  status: VatFilingStatus;
  preparedAt: Date | null;
}): void {
  if (!isFinalKind(input.kind)) {
    throw new AppException(
      ErrorCodes.VALIDATION_ERROR,
      '기타매출은 1~6월·7~12월 확정 신고에서만 입력할 수 있습니다.',
      HttpStatus.UNPROCESSABLE_ENTITY,
      { kind: input.kind },
    );
  }

  if (input.status === VatFilingStatus.FILED) {
    throw new AppException(
      ErrorCodes.VAT_ALREADY_FILED,
      '이미 신고 완료된 부가세 건은 기타매출을 변경할 수 없습니다.',
      HttpStatus.CONFLICT,
    );
  }

  if (input.preparedAt == null) {
    throw new AppException(
      ErrorCodes.VALIDATION_ERROR,
      '신고값 집계(prepare) 후 기타매출을 입력할 수 있습니다.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
}

/** docs/30 §7-2 — (4) 수동 보정 → ㉮ = (1) + (4) */
export function applyOtherSalesToAmounts(
  base: VatAggregationAmounts,
  otherSales: OtherSalesAmounts,
): VatAggregationAmounts {
  const otherSalesSupply = Math.max(0, otherSales.supplyAmount);
  const otherSalesVat = Math.max(0, otherSales.vatAmount);
  const outputVatTotal = base.outputVatTotal + otherSalesVat;
  const primaryNetVat = outputVatTotal - base.inputVatDeductible;

  return {
    ...base,
    otherSalesSupply,
    otherSalesVat,
    outputVatTotal,
    primaryNetVat,
  };
}
