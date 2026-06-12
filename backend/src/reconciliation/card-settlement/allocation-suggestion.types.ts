import type { SuggestionConfidence } from '@prisma/client';

export interface CalendarMonthKey {
  year: number;
  month: number;
}

export interface SuggestionCalendarMonthLine extends CalendarMonthKey {
  amount: number;
}

export interface SuggestionCardLine {
  paymentCardId: string;
  issuerName: string;
  amount: number;
  calendarMonths: SuggestionCalendarMonthLine[];
}

export interface AllocationSuggestionResult {
  paymentEventId: string;
  totalAmount: number;
  confidence: SuggestionConfidence;
  userMessage: string;
  cardLines: SuggestionCardLine[];
  billingPeriodKey: string | null;
}

export interface AllocationWriteLine extends CalendarMonthKey {
  amount: number;
  paymentCardId?: string;
  billingPeriodKey?: string;
}
