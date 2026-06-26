import { Module, forwardRef } from '@nestjs/common';
import { VatModule } from '../vat/vat.module';
import { ReconciliationModule } from '../reconciliation/reconciliation.module';
import { ClosingController } from './closing.controller';
import { ClosingReadinessService } from './closing-readiness.service';
import { ClosingAuditService } from './closing-audit.service';
import { ClosingMonthGuardService } from './closing-month-guard.service';
import { MonthlyTaskWaiveService } from './monthly-task-waive.service';

@Module({
  imports: [forwardRef(() => ReconciliationModule), VatModule],
  controllers: [ClosingController],
  providers: [
    ClosingReadinessService,
    ClosingAuditService,
    ClosingMonthGuardService,
    MonthlyTaskWaiveService,
  ],
  exports: [
    ClosingReadinessService,
    ClosingMonthGuardService,
    MonthlyTaskWaiveService,
  ],
})
export class ClosingModule {}
