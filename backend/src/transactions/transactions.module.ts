import { Module } from '@nestjs/common';
import { TransactionsController } from './transactions.controller';
import { TransactionsReviewController } from './transactions-review.controller';
import { TransactionsService } from './transactions.service';
import { TransactionsReviewService } from './transactions-review.service';
import { TransactionReviewAuditService } from './audit/transaction-review-audit.service';
import { StateMachineModule } from '../common/state-machine/state-machine.module';
import { AccountingModule } from '../accounting/accounting.module';
import { ClosingModule } from '../closing/closing.module';
import { ReconciliationModule } from '../reconciliation/reconciliation.module';

@Module({
  imports: [
    StateMachineModule,
    AccountingModule,
    ClosingModule,
    ReconciliationModule,
  ],
  controllers: [TransactionsReviewController, TransactionsController],
  providers: [
    TransactionsService,
    TransactionsReviewService,
    TransactionReviewAuditService,
  ],
  exports: [TransactionsService, TransactionsReviewService],
})
export class TransactionsModule {}
