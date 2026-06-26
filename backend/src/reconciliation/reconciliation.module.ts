import { Module, forwardRef } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { CorporationAccessModule } from '../common/corporation/corporation-access.module';
import { StateMachineModule } from '../common/state-machine/state-machine.module';
import { CorporationsModule } from '../corporations/corporations.module';
import { SettlementJournalService } from '../accounting/settlement-journal.service';
import { ClosingModule } from '../closing/closing.module';
import { ReconciliationController } from './reconciliation.controller';
import { ReconciliationService } from './reconciliation.service';
import { CardSettlementService } from './card-settlement/card-settlement.service';
import { AllocationSuggestionService } from './card-settlement/allocation-suggestion.service';
import { ApOccurrenceIngestService } from './ap-occurrence/ap-occurrence-ingest.service';
import { ArOccurrenceIngestService } from './ar-occurrence/ar-occurrence-ingest.service';
import { ArSalesReviewService } from './ar-occurrence/ar-sales-review.service';
import { VendorService } from './ap-occurrence/vendor.service';
import { ApSettlementService } from './ap-settlement/ap-settlement.service';
import { ArSettlementService } from './ar-settlement/ar-settlement.service';
import { CardSalesAccountingService } from './card-sales-occurrence/card-sales-accounting.service';
import { CardSalesOccurrenceIngestService } from './card-sales-occurrence/card-sales-occurrence-ingest.service';

@Module({
  imports: [
    CorporationAccessModule,
    StateMachineModule,
    CorporationsModule,
    AccountingModule,
    forwardRef(() => ClosingModule),
  ],
  controllers: [ReconciliationController],
  providers: [
    ReconciliationService,
    CardSettlementService,
    AllocationSuggestionService,
    SettlementJournalService,
    ApOccurrenceIngestService,
    ArOccurrenceIngestService,
    ArSalesReviewService,
    VendorService,
    ApSettlementService,
    ArSettlementService,
    CardSalesOccurrenceIngestService,
    CardSalesAccountingService,
  ],
  exports: [
    ReconciliationService,
    CardSettlementService,
    ApOccurrenceIngestService,
    ArOccurrenceIngestService,
    ArSalesReviewService,
    VendorService,
    ApSettlementService,
    ArSettlementService,
    CardSalesOccurrenceIngestService,
    CardSalesAccountingService,
  ],
})
export class ReconciliationModule {}
