import { HttpStatus } from '@nestjs/common';
import { TransactionProcessingKind } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';

export const SETTLEMENT_NOT_EXPENSE_MESSAGE =
  '카드값 납부 건은 거래 검토·비용 확정 대상이 아닙니다. 카드값 납부 확인 화면에서 처리해 주세요.';

const CARD_SETTLEMENT_KINDS: TransactionProcessingKind[] = [
  TransactionProcessingKind.BANK_SETTLEMENT_CANDIDATE,
];

export const AP_SETTLEMENT_NOT_EXPENSE_MESSAGE =
  '미지급금 지급 건은 거래 검토·비용 확정 대상이 아닙니다. 미지급금 지급 확인 화면에서 처리해 주세요.';

export const AR_SETTLEMENT_NOT_EXPENSE_MESSAGE =
  '매출대금 입금 건은 거래 검토·비용 확정 대상이 아닙니다. 매출대금 수금 확인 화면에서 처리해 주세요.';

/** @deprecated assertOccurrenceJournalAllowed 사용 */
export function assertExpenseOccurrenceProcessingKind(
  processingKind: TransactionProcessingKind,
  transactionId?: string,
): void {
  assertOccurrenceJournalAllowed(processingKind, transactionId);
}

export function assertOccurrenceJournalAllowed(
  processingKind: TransactionProcessingKind,
  transactionId?: string,
): void {
  if (processingKind === TransactionProcessingKind.AP_PAYMENT_CANDIDATE) {
    throw new AppException(
      ErrorCodes.SETTLEMENT_NOT_EXPENSE,
      AP_SETTLEMENT_NOT_EXPENSE_MESSAGE,
      HttpStatus.CONFLICT,
      { transactionId, processingKind },
    );
  }

  if (processingKind === TransactionProcessingKind.PREPAID_CANDIDATE) {
    throw new AppException(
      ErrorCodes.SETTLEMENT_NOT_EXPENSE,
      '선지급 건은 거래 검토·비용 확정 대상이 아닙니다.',
      HttpStatus.CONFLICT,
      { transactionId, processingKind },
    );
  }

  if (processingKind === TransactionProcessingKind.AR_COLLECTION_CANDIDATE) {
    throw new AppException(
      ErrorCodes.SETTLEMENT_NOT_EXPENSE,
      AR_SETTLEMENT_NOT_EXPENSE_MESSAGE,
      HttpStatus.CONFLICT,
      { transactionId, processingKind },
    );
  }

  if (processingKind === TransactionProcessingKind.ADVANCE_RECEIVED_CANDIDATE) {
    throw new AppException(
      ErrorCodes.SETTLEMENT_NOT_EXPENSE,
      '선수금 입금 건은 거래 검토·비용 확정 대상이 아닙니다. 매출대금 수금 확인 화면에서 처리해 주세요.',
      HttpStatus.CONFLICT,
      { transactionId, processingKind },
    );
  }

  if (CARD_SETTLEMENT_KINDS.includes(processingKind)) {
    throw new AppException(
      ErrorCodes.SETTLEMENT_NOT_EXPENSE,
      SETTLEMENT_NOT_EXPENSE_MESSAGE,
      HttpStatus.CONFLICT,
      { transactionId, processingKind },
    );
  }
}

export function assertApOccurrenceVendorLinked(
  processingKind: TransactionProcessingKind,
  vendorId: string | null | undefined,
  transactionId?: string,
): void {
  if (
    (processingKind === TransactionProcessingKind.AP_OCCURRENCE ||
      processingKind === TransactionProcessingKind.AR_OCCURRENCE) &&
    !vendorId?.trim()
  ) {
    throw new AppException(
      ErrorCodes.VENDOR_NOT_LINKED,
      '사업자번호를 입력해 거래처를 연결한 뒤 회계 확정해 주세요.',
      HttpStatus.UNPROCESSABLE_ENTITY,
      { transactionId, processingKind },
    );
  }
}
