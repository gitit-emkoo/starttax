import { BillingCycleKind, SuggestionConfidence } from '@prisma/client';
import {
  assembleSuggestionResult,
  buildCalendarMonthBreakdown,
  buildCardSuggestionLines,
  resolveBillingPeriodForPayment,
} from './allocation-suggestion.util';
import { AllocationSuggestionService } from './allocation-suggestion.service';

/**
 * T16 / 다카드 분리 출금 — 실기기 없이 간접 검증하는 시나리오 테스트
 */
describe('allocation-suggestion scenarios (T16 / multi-card separate withdrawals)', () => {
  const service = new AllocationSuggestionService(
    {} as never,
    {} as never,
  );

  describe('T16 — 삼성 10~익9, 2/25 출금 50만, 1월30+2월20 사용', () => {
    const paymentDate = new Date('2026-02-25T00:00:00.000Z');
    const usageByMonth = new Map([
      ['2026-1', 300_000],
      ['2026-2', 200_000],
    ]);

    it('청구기간 key = 2026-01-10~2026-02-09', () => {
      const period = resolveBillingPeriodForPayment({
        paymentDate,
        billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
        billingCycleStartDay: 10,
      });
      expect(period?.billingPeriodKey).toBe('2026-01-10~2026-02-09');
    });

    it('월별 breakdown 합 = 출금액', () => {
      const { lines } = buildCalendarMonthBreakdown({
        cardAmount: 500_000,
        paymentDate,
        billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
        billingCycleStartDay: 10,
        usageByMonth,
      });
      const sum = lines.reduce((s, l) => s + l.amount, 0);
      expect(lines).toEqual([
        { year: 2026, month: 1, amount: 300_000 },
        { year: 2026, month: 2, amount: 200_000 },
      ]);
      expect(sum).toBe(500_000);
    });

    it('userMessage = 1월 + 2월 제안 문구', () => {
      const { cardLines, billingPeriodKey } = buildCardSuggestionLines([
        {
          paymentCardId: 'card-samsung',
          issuerName: '삼성카드',
          amount: 500_000,
          billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
          billingCycleStartDay: 10,
          usageByMonth,
          paymentDate,
        },
      ]);

      const result = assembleSuggestionResult({
        paymentEventId: 'pe-t16',
        totalAmount: 500_000,
        paymentDate,
        cardLines,
        billingPeriodKey,
        hasUsageData: true,
      });

      expect(result.confidence).toBe(SuggestionConfidence.HIGH);
      expect(result.userMessage).toBe(
        '이번 출금은 1월 300,000원 + 2월 200,000원 사용분으로 보여요. 맞나요?',
      );
    });

    it('acceptSuggestion 저장 라인 = 2줄 + billingPeriodKey', () => {
      const suggestion = assembleSuggestionResult({
        paymentEventId: 'pe-t16',
        totalAmount: 500_000,
        paymentDate,
        cardLines: [
          {
            paymentCardId: 'card-samsung',
            issuerName: '삼성카드',
            amount: 500_000,
            calendarMonths: [
              { year: 2026, month: 1, amount: 300_000 },
              { year: 2026, month: 2, amount: 200_000 },
            ],
          },
        ],
        billingPeriodKey: '2026-01-10~2026-02-09',
        hasUsageData: true,
      });

      const writeLines = service.suggestionToWriteLines(suggestion);
      expect(writeLines).toHaveLength(2);
      expect(writeLines[0]).toMatchObject({
        year: 2026,
        month: 1,
        amount: 300_000,
        paymentCardId: 'card-samsung',
        billingPeriodKey: '2026-01-10~2026-02-09',
      });
      expect(writeLines.reduce((s, l) => s + l.amount, 0)).toBe(500_000);
    });
  });

  describe('T15 — 우리·신한 2카드, 통장 출금 2건 (카드사별 각각 확인)', () => {
    const paymentDate = new Date('2026-03-25T00:00:00.000Z');

    it('PaymentEvent 1건 = 단일 카드 suggestion (우리 40만)', () => {
      const { cardLines } = buildCardSuggestionLines([
        {
          paymentCardId: 'woori',
          issuerName: '우리카드',
          amount: 400_000,
          billingCycleKind: BillingCycleKind.CALENDAR_MONTH,
          billingCycleStartDay: null,
          usageByMonth: new Map([['2026-2', 600_000]]),
          paymentDate,
        },
      ]);

      const result = assembleSuggestionResult({
        paymentEventId: 'pe-woori',
        totalAmount: 400_000,
        paymentDate,
        cardLines,
        billingPeriodKey: null,
        hasUsageData: true,
      });

      expect(result.confidence).toBe(SuggestionConfidence.HIGH);
      expect(cardLines).toHaveLength(1);
      expect(cardLines[0]?.issuerName).toBe('우리카드');
      expect(cardLines[0]?.amount).toBe(400_000);
    });

    it('PaymentEvent 1건 = 단일 카드 suggestion (신한 35만)', () => {
      const { cardLines } = buildCardSuggestionLines([
        {
          paymentCardId: 'shinhan',
          issuerName: '신한카드',
          amount: 350_000,
          billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
          billingCycleStartDay: 1,
          usageByMonth: new Map([['2026-2', 500_000]]),
          paymentDate,
        },
      ]);

      expect(cardLines).toHaveLength(1);
      expect(cardLines[0]?.amount).toBe(350_000);
      expect(cardLines.reduce((s, c) => s + c.amount, 0)).toBe(350_000);
    });
  });

  describe('현재 실 테스트 가능한 단일카드·우리(CALENDAR_MONTH) 경로', () => {
    it('usage 없으면 C-a fallback + HIGH', () => {
      const paymentDate = new Date('2026-05-27T00:00:00.000Z');
      const { cardLines } = buildCardSuggestionLines([
        {
          paymentCardId: 'woori',
          issuerName: '우리카드',
          amount: 623_423,
          billingCycleKind: BillingCycleKind.CALENDAR_MONTH,
          billingCycleStartDay: null,
          usageByMonth: new Map(),
          paymentDate,
        },
      ]);

      const result = assembleSuggestionResult({
        paymentEventId: 'pe-single',
        totalAmount: 623_423,
        paymentDate,
        cardLines,
        billingPeriodKey: null,
        hasUsageData: false,
      });

      expect(result.confidence).toBe(SuggestionConfidence.HIGH);
      expect(result.cardLines[0]?.calendarMonths).toEqual([
        { year: 2026, month: 5, amount: 623_423 },
      ]);
      expect(result.userMessage).toContain('5월');
    });
  });

  describe('엣지 — 부분 납부·반올림', () => {
    it('출금 50만 < 사용합 80만 → usage 비율로 50만만 배분', () => {
      const { lines } = buildCalendarMonthBreakdown({
        cardAmount: 500_000,
        paymentDate: new Date('2026-02-25T00:00:00.000Z'),
        billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
        billingCycleStartDay: 10,
        usageByMonth: new Map([
          ['2026-1', 480_000],
          ['2026-2', 320_000],
        ]),
      });

      expect(lines.reduce((s, l) => s + l.amount, 0)).toBe(500_000);
      expect(lines[0]?.amount).toBe(300_000);
      expect(lines[1]?.amount).toBe(200_000);
    });

    it('startDay=1(신한) — invalid 00일 key 없음', () => {
      const period = resolveBillingPeriodForPayment({
        paymentDate: new Date('2026-02-25T00:00:00.000Z'),
        billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
        billingCycleStartDay: 1,
      });
      expect(period?.billingPeriodKey).not.toContain('-00');
      expect(period?.billingPeriodKey).toBe('2026-01-01~2026-01-31');
      expect(period?.calendarMonths).toEqual([{ year: 2026, month: 1 }]);
    });
  });
});
