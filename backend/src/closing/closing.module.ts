import { Module, forwardRef } from '@nestjs/common';
import { ReconciliationModule } from '../reconciliation/reconciliation.module';
import { ClosingController } from './closing.controller';
import { ClosingReadinessService } from './closing-readiness.service';
import { ClosingAuditService } from './closing-audit.service';
import { ClosingMonthGuardService } from './closing-month-guard.service';

@Module({
  imports: [forwardRef(() => ReconciliationModule)],
  controllers: [ClosingController],
  providers: [
    ClosingReadinessService,
    ClosingAuditService,
    ClosingMonthGuardService,
  ],
  exports: [ClosingReadinessService, ClosingMonthGuardService],
})
export class ClosingModule {}
