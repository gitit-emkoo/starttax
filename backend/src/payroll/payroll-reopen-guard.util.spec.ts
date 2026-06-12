import {
  assertPayrollReopenAllowed,
  countPostedPayrollSettlementsForMonth,
} from './payroll-reopen-guard.util';
import { JournalLineSide } from '@prisma/client';

function mockClient(state: {
  run?: {
    journalEntries: Array<{
      lines: Array<{
        accountTitle: string;
        subAccountTitle: string | null;
        side: JournalLineSide;
      }>;
    }>;
  } | null;
  postedApCount: number;
}) {
  return {
    payrollExpenseRun: {
      findUnique: jest.fn().mockResolvedValue(state.run),
    },
    apPaymentEvent: {
      count: jest.fn().mockResolvedValue(state.postedApCount),
    },
  };
}

describe('payroll reopen guard', () => {
  it('발생전표 없으면 0', async () => {
    const client = mockClient({ run: null, postedApCount: 0 });
    await expect(
      countPostedPayrollSettlementsForMonth(client, 'corp1', 2026, 5),
    ).resolves.toBe(0);
  });

  it('POSTED 급여 상계 있으면 reopen 차단', async () => {
    const client = mockClient({
      run: {
        journalEntries: [
          {
            lines: [
              {
                accountTitle: '예수금',
                subAccountTitle: '국세청',
                side: JournalLineSide.CREDIT,
              },
            ],
          },
        ],
      },
      postedApCount: 1,
    });

    await expect(
      assertPayrollReopenAllowed(client, 'corp1', 2026, 5),
    ).rejects.toMatchObject({ code: 'PAYROLL_REOPEN_BLOCKED' });
  });

  it('상계 없으면 reopen 허용', async () => {
    const client = mockClient({
      run: {
        journalEntries: [
          {
            lines: [
              {
                accountTitle: '미지급급여',
                subAccountTitle: '홍길동',
                side: JournalLineSide.CREDIT,
              },
            ],
          },
        ],
      },
      postedApCount: 0,
    });

    await expect(
      assertPayrollReopenAllowed(client, 'corp1', 2026, 5),
    ).resolves.toBeUndefined();
  });
});
