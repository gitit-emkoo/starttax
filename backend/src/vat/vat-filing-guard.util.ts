import { HttpStatus } from '@nestjs/common';
import { VatFilingKind, VatFilingStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';

export function assertVatMarkFiledReady(status: VatFilingStatus): void {
  if (status === VatFilingStatus.FILED) {
    throw new AppException(
      ErrorCodes.VAT_ALREADY_FILED,
      '이미 신고 완료 처리된 부가세 건입니다.',
      HttpStatus.CONFLICT,
    );
  }

  if (status !== VatFilingStatus.READY_TO_FILE) {
    throw new AppException(
      ErrorCodes.VAT_NOT_READY_TO_FILE,
      '신고값 확인(confirm) 후 신고 완료 처리할 수 있습니다.',
      HttpStatus.UNPROCESSABLE_ENTITY,
      { status },
    );
  }
}

export function isProvisionalVatKind(kind: VatFilingKind): boolean {
  return (
    kind === VatFilingKind.PROVISIONAL_H1 ||
    kind === VatFilingKind.PROVISIONAL_H2
  );
}

export function isFinalVatKind(kind: VatFilingKind): boolean {
  return kind === VatFilingKind.FINAL_H1 || kind === VatFilingKind.FINAL_H2;
}

/** 귀속월이 FILED VatFiling 과세기간에 포함되는지 */
export function monthInVatPeriod(
  year: number,
  month: number,
  periodStart: Date,
  periodEnd: Date,
): boolean {
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const monthEnd = new Date(Date.UTC(year, month, 0));
  const start = periodStart.getTime();
  const end = periodEnd.getTime();
  return monthStart.getTime() <= end && monthEnd.getTime() >= start;
}

export type FiledVatFilingRef = {
  id: string;
  kind: VatFilingKind;
  filingKey: string;
  periodStart: Date;
  periodEnd: Date;
};

export function assertMonthReopenNotBlockedByFiledVat(
  year: number,
  month: number,
  filedFilings: FiledVatFilingRef[],
): void {
  const blocking = filedFilings.find((filing) =>
    monthInVatPeriod(year, month, filing.periodStart, filing.periodEnd),
  );

  if (!blocking) {
    return;
  }

  if (isFinalVatKind(blocking.kind)) {
    throw new AppException(
      ErrorCodes.VAT_NEED_EXPERT_REVIEW,
      '확정 부가세 신고가 완료된 기간의 월 마감은 취소할 수 없습니다. 수정신고는 세무 전문가와 상담해 주세요.',
      HttpStatus.CONFLICT,
      { filingId: blocking.id, filingKey: blocking.filingKey, year, month },
    );
  }

  throw new AppException(
    ErrorCodes.VAT_REOPEN_PROVISIONAL,
    '예정 부가세 신고가 완료된 기간입니다. 거래·월 마감 변경 시 같은 과세기간의 확정 신고(1~6월분·7~12월분) 집계에 영향이 있습니다.',
    HttpStatus.CONFLICT,
    { filingId: blocking.id, filingKey: blocking.filingKey, year, month },
  );
}
