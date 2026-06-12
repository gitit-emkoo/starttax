import {
  ApPaymentEventStatus,
  JournalLineSide,
  Prisma,
} from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';

export const PAYROLL_SETTLEMENT_DEBIT_ACCOUNTS = [
  '예수금',
  '미지급급여',
] as const;

type PrismaClientLike = {
  payrollExpenseRun: Pick<
    Prisma.PayrollExpenseRunDelegate,
    'findUnique'
  >;
  apPaymentEvent: Pick<Prisma.ApPaymentEventDelegate, 'count'>;
};

/** 해당 귀속월 급여 발생전표에 대한 통장 상계(POSTED) 건수 */
export async function countPostedPayrollSettlementsForMonth(
  client: PrismaClientLike,
  corporationId: string,
  year: number,
  month: number,
): Promise<number> {
  const run = await client.payrollExpenseRun.findUnique({
    where: { corporationId_year_month: { corporationId, year, month } },
    include: {
      journalEntries: { include: { lines: true } },
    },
  });
  if (!run) return 0;

  const liabilitySubs = new Set<string>();
  for (const entry of run.journalEntries) {
    for (const line of entry.lines) {
      if (
        line.side === JournalLineSide.CREDIT &&
        (PAYROLL_SETTLEMENT_DEBIT_ACCOUNTS as readonly string[]).includes(
          line.accountTitle,
        )
      ) {
        const sub = line.subAccountTitle?.trim();
        if (sub) liabilitySubs.add(sub);
      }
    }
  }
  if (liabilitySubs.size === 0) return 0;

  return client.apPaymentEvent.count({
    where: {
      corporationId,
      status: ApPaymentEventStatus.POSTED,
      debitAccountTitle: { in: [...PAYROLL_SETTLEMENT_DEBIT_ACCOUNTS] },
      subAccountTitle: { in: [...liabilitySubs] },
    },
  });
}

export async function assertPayrollReopenAllowed(
  client: PrismaClientLike,
  corporationId: string,
  year: number,
  month: number,
): Promise<void> {
  const posted = await countPostedPayrollSettlementsForMonth(
    client,
    corporationId,
    year,
    month,
  );
  if (posted > 0) {
    throw new AppException(
      ErrorCodes.PAYROLL_REOPEN_BLOCKED,
      '통장에서 급여·세금·4대보험 상계가 완료된 달은 마감 취소할 수 없습니다. 세무 전문가에게 문의해 주세요.',
      HttpStatus.CONFLICT,
      { year, month, postedSettlementCount: posted },
    );
  }
}
