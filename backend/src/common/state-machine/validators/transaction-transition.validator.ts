import { TransactionStatus } from '@prisma/client';
import { isTransactionTransitionAllowed } from '../transitions/transaction.transitions';

export class TransactionTransitionValidator {
  validate(from: TransactionStatus, to: TransactionStatus): void {
    if (from === to) {
      return;
    }
    if (!isTransactionTransitionAllowed(from, to)) {
      throw new Error(
        `INVALID_STATE_TRANSITION: ${from} -> ${to}`,
      );
    }
  }
}
