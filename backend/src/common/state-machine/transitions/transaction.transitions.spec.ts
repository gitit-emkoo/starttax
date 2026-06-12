import { TransactionStatus } from '@prisma/client';
import {
  isTransactionTransitionAllowed,
  TRANSACTION_ALLOWED_TRANSITIONS,
} from './transaction.transitions';

describe('Transaction transitions (SSoT)', () => {
  it('allows USER_CONFIRMED -> ACCOUNTING_PROCESSING', () => {
    expect(
      isTransactionTransitionAllowed(
        TransactionStatus.USER_CONFIRMED,
        TransactionStatus.ACCOUNTING_PROCESSING,
      ),
    ).toBe(true);
  });

  it('allows ACCOUNTING_PROCESSING -> ACCOUNTING_CONFIRMED', () => {
    expect(
      isTransactionTransitionAllowed(
        TransactionStatus.ACCOUNTING_PROCESSING,
        TransactionStatus.ACCOUNTING_CONFIRMED,
      ),
    ).toBe(true);
  });

  it('allows ACCOUNTING_PROCESSING rollback to NEED_REVIEW on journal validation failure', () => {
    expect(
      isTransactionTransitionAllowed(
        TransactionStatus.ACCOUNTING_PROCESSING,
        TransactionStatus.NEED_REVIEW,
      ),
    ).toBe(true);
  });

  it('allows ACCOUNTING_PROCESSING rollback to USER_CONFIRMED (legacy)', () => {
    expect(
      isTransactionTransitionAllowed(
        TransactionStatus.ACCOUNTING_PROCESSING,
        TransactionStatus.USER_CONFIRMED,
      ),
    ).toBe(true);
  });

  it('forbids RAW -> USER_CONFIRMED', () => {
    expect(
      isTransactionTransitionAllowed(
        TransactionStatus.RAW,
        TransactionStatus.USER_CONFIRMED,
      ),
    ).toBe(false);
  });

  it('forbids RAW -> ACCOUNTING_CONFIRMED', () => {
    expect(
      isTransactionTransitionAllowed(
        TransactionStatus.RAW,
        TransactionStatus.ACCOUNTING_CONFIRMED,
      ),
    ).toBe(false);
  });

  it('forbids USER_CONFIRMED -> CLOSING_CONNECTED', () => {
    expect(
      isTransactionTransitionAllowed(
        TransactionStatus.USER_CONFIRMED,
        TransactionStatus.CLOSING_CONNECTED,
      ),
    ).toBe(false);
  });

  it('forbids ACCOUNTING_CONFIRMED -> CLOSING_CONNECTED', () => {
    expect(
      isTransactionTransitionAllowed(
        TransactionStatus.ACCOUNTING_CONFIRMED,
        TransactionStatus.CLOSING_CONNECTED,
      ),
    ).toBe(false);
  });

  it('CLOSING_CONNECTED has no outbound transitions', () => {
    expect(TRANSACTION_ALLOWED_TRANSITIONS[TransactionStatus.CLOSING_CONNECTED]).toEqual([]);
  });
});
