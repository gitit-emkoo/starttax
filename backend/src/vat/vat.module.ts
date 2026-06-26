import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { CorporationAccessModule } from '../common/corporation/corporation-access.module';
import { StateMachineModule } from '../common/state-machine/state-machine.module';
import { VatAggregationService } from './vat-aggregation.service';
import { VatCrossProofDuplicateService } from './vat-cross-proof-duplicate.service';
import { VatFilingGuardService } from './vat-filing-guard.service';
import { VatEligibilityService } from './vat-eligibility.service';
import { VatFilingController } from './vat-filing.controller';
import { VatFilingService } from './vat-filing.service';
import { VatPaperInvoiceService } from './vat-paper-invoice.service';

@Module({
  imports: [CorporationAccessModule, AccountingModule, StateMachineModule],
  controllers: [VatFilingController],
  providers: [
    VatCrossProofDuplicateService,
    VatFilingGuardService,
    VatAggregationService,
    VatEligibilityService,
    VatFilingService,
    VatPaperInvoiceService,
  ],
  exports: [
    VatCrossProofDuplicateService,
    VatFilingGuardService,
    VatAggregationService,
    VatEligibilityService,
    VatFilingService,
  ],
})
export class VatModule {}
