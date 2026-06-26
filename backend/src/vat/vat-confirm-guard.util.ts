import { HttpStatus } from '@nestjs/common';
import { VatFilingStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import type { VatJournalCrossCheck } from './vat-aggregation.types';
import {
  VatEligibilityStatus,
  type VatEligibilityResult,
} from './vat-eligibility.types';

export type VatConfirmGateInput = {
  status: VatFilingStatus;
  preparedAt: Date | null;
  omissionCheckCompletedAt: Date | null;
  eligibility: VatEligibilityResult;
  pendingBlockingCount: number;
  crossCheck: VatJournalCrossCheck | null;
  needsReprepare: boolean;
};

export function assertVatConfirmReady(input: VatConfirmGateInput): void {
  if (input.status === VatFilingStatus.FILED) {
    throw new AppException(
      ErrorCodes.VAT_ALREADY_FILED,
      '이미 신고 완료된 부가세 건입니다.',
      HttpStatus.CONFLICT,
    );
  }

  if (input.status === VatFilingStatus.READY_TO_FILE) {
    return;
  }

  if (input.status !== VatFilingStatus.REVIEWING || input.preparedAt == null) {
    throw new AppException(
      ErrorCodes.VALIDATION_ERROR,
      '신고값 집계(prepare) 후 확인할 수 있습니다.',
      HttpStatus.UNPROCESSABLE_ENTITY,
      { status: input.status },
    );
  }

  if (input.needsReprepare) {
    throw new AppException(
      ErrorCodes.VALIDATION_ERROR,
      '거래·중복 처리 변경으로 집계가 달라졌습니다. 다시 집계(prepare)해 주세요.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }

  if (
    input.status === VatFilingStatus.REVIEWING &&
    input.omissionCheckCompletedAt == null
  ) {
    throw new AppException(
      ErrorCodes.VAT_OMISSION_CHECK_REQUIRED,
      '누락된 종이계산서 확인을 완료한 뒤 신고값을 확인해 주세요.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }

  if (input.eligibility.status === VatEligibilityStatus.PROVISIONAL_ASSESSMENT_ONLY) {
    throw new AppException(
      ErrorCodes.VAT_PROVISIONAL_ASSESSMENT_ONLY,
      '예정고지 대상은 홈택스 고지서 기준으로 납부 안내만 제공됩니다.',
      HttpStatus.OK,
    );
  }

  if (input.eligibility.status === VatEligibilityStatus.NEED_EXPERT_REVIEW) {
    throw new AppException(
      ErrorCodes.VAT_NEED_EXPERT_REVIEW,
      '전문가 검토가 필요한 항목이 있어 셀프 신고를 진행할 수 없습니다.',
      HttpStatus.FORBIDDEN,
      { reasons: input.eligibility.reasons },
    );
  }

  if (input.eligibility.status === VatEligibilityStatus.NEED_DATA_COMPLETION) {
    const reasonText = input.eligibility.reasons.join(' ');
    const code = reasonText.includes('미확정 거래')
      ? ErrorCodes.VAT_UNCONFIRMED_TRANSACTIONS
      : reasonText.includes('장부 마감')
        ? ErrorCodes.VAT_PERIOD_MONTH_NOT_CLOSED
        : ErrorCodes.VALIDATION_ERROR;

    throw new AppException(
      code,
      input.eligibility.reasons[0] ??
        '신고 전 데이터 보완·월 마감이 필요합니다.',
      HttpStatus.UNPROCESSABLE_ENTITY,
      { reasons: input.eligibility.reasons },
    );
  }

  if (input.pendingBlockingCount > 0) {
    throw new AppException(
      ErrorCodes.VAT_CROSS_DUPLICATE_BLOCKING,
      `교차 중복 의심 ${input.pendingBlockingCount}건을 해소한 뒤 신고값을 확인해 주세요.`,
      HttpStatus.UNPROCESSABLE_ENTITY,
      { pendingBlockingCount: input.pendingBlockingCount },
    );
  }

  if (input.crossCheck && !input.crossCheck.isWithinTolerance) {
    throw new AppException(
      ErrorCodes.VAT_JOURNAL_MISMATCH,
      '거래 집계와 전표 부가세 금액이 일치하지 않습니다. 전표·거래를 확인해 주세요.',
      HttpStatus.UNPROCESSABLE_ENTITY,
      {
        outputDelta: input.crossCheck.outputDelta,
        inputDelta: input.crossCheck.inputDelta,
      },
    );
  }
}
