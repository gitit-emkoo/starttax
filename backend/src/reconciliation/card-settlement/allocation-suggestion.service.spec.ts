import { BillingCycleKind, CorporationCardType } from '@prisma/client';
import { AllocationSuggestionService } from './allocation-suggestion.service';

function mockPrismaForT16() {
  const samsungCard = {
    id: 'card-samsung',
    corporationId: 'corp-1',
    cardType: CorporationCardType.CREDIT,
    issuerName: '삼성카드',
    issuerKey: '삼성',
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 10,
    billingCycleSource: null,
    paymentDayOfMonth: 25,
    paymentDaySource: null,
    isActive: true,
    linkedBankAccountId: 'bank-1',
  };

  return {
    paymentEvent: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'pe-1',
        corporationId: 'corp-1',
        paymentDate: new Date('2026-02-25T00:00:00.000Z'),
        amount: 500_000,
        cardIssuerKey: '삼성',
        paymentCardId: null,
        status: 'CANDIDATE',
        bankTransaction: {
          merchantName: '삼성카드대금',
          rawPayload: { __direction: 'WITHDRAW' },
          sourceFile: { corporationBankAccountId: 'bank-1' },
        },
      }),
    },
    corporationPaymentCard: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([samsungCard]),
    },
    journalEntry: {
      findMany: jest.fn().mockResolvedValue([
        {
          transaction: {
            transactionDate: new Date('2026-01-15T00:00:00.000Z'),
            merchantName: '스타벅스',
            rawPayload: {},
          },
          lines: [{ amount: 300_000 }],
        },
        {
          transaction: {
            transactionDate: new Date('2026-02-05T00:00:00.000Z'),
            merchantName: '쿠팡',
            rawPayload: {},
          },
          lines: [{ amount: 200_000 }],
        },
      ]),
    },
    paymentAllocation: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { amount: null } }),
    },
  };
}

describe('AllocationSuggestionService (mocked T16)', () => {
  it('buildSuggestionForEvent — 삼성 2/25 50만 → 1월30+2월20 HIGH', async () => {
    const prisma = mockPrismaForT16();
    const service = new AllocationSuggestionService(prisma as never, {} as never);

    const result = await service.buildSuggestionForEvent({
      id: 'pe-1',
      corporationId: 'corp-1',
      paymentDate: new Date('2026-02-25T00:00:00.000Z'),
      amount: 500_000,
      cardIssuerKey: '삼성',
      paymentCardId: null,
      bankTransaction: {
        merchantName: '삼성카드대금',
        rawPayload: {},
        sourceFile: { corporationBankAccountId: 'bank-1' },
      },
    });

    expect(result.confidence).toBe('HIGH');
    expect(result.cardLines).toHaveLength(1);
    expect(result.cardLines[0]?.calendarMonths).toEqual([
      { year: 2026, month: 1, amount: 300_000 },
      { year: 2026, month: 2, amount: 200_000 },
    ]);
    expect(result.userMessage).toContain('1월');
    expect(result.userMessage).toContain('2월');
    expect(result.billingPeriodKey).toBe('2026-01-10~2026-02-09');

    const writeLines = service.suggestionToWriteLines(result);
    expect(writeLines).toHaveLength(2);
    expect(writeLines.reduce((s, l) => s + l.amount, 0)).toBe(500_000);
  });

  it('카드 미매칭 → C-a fallback HIGH (출금월 1줄)', async () => {
    const prisma = mockPrismaForT16();
    prisma.corporationPaymentCard.findMany.mockResolvedValue([]);

    const service = new AllocationSuggestionService(prisma as never, {} as never);
    const result = await service.buildSuggestionForEvent({
      id: 'pe-2',
      corporationId: 'corp-1',
      paymentDate: new Date('2026-02-25T00:00:00.000Z'),
      amount: 500_000,
      cardIssuerKey: null,
      paymentCardId: null,
      bankTransaction: {
        merchantName: '카드대금',
        rawPayload: {},
        sourceFile: { corporationBankAccountId: 'bank-1' },
      },
    });

    expect(result.confidence).toBe('HIGH');
    expect(result.cardLines[0]?.calendarMonths).toEqual([
      { year: 2026, month: 2, amount: 500_000 },
    ]);
  });
});
