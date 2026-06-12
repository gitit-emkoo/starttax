import { Module } from '@nestjs/common';
import { JournalEntryService } from './journal-entry.service';
import { ClassificationRuleEngineService } from './rules/classification-rule-engine.service';
import { ClassificationService } from './classification/classification.service';
import { StateMachineModule } from '../common/state-machine/state-machine.module';

@Module({
  imports: [StateMachineModule],
  providers: [
    JournalEntryService,
    ClassificationRuleEngineService,
    ClassificationService,
  ],
  exports: [
    JournalEntryService,
    ClassificationRuleEngineService,
    ClassificationService,
  ],
})
export class AccountingModule {}
