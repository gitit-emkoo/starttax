import { Module, forwardRef } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { ParsersModule } from '../parsers/parsers.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { UploadsController } from './uploads.controller';
import { TransactionsUploadController } from './transactions-upload.controller';
import { UploadsService } from './uploads.service';
import { SupabaseStorageService } from './storage/supabase-storage.service';
import { ParserJobService } from './jobs/parser-job.service';
import { ParserJobProcessor } from './jobs/parser-job.processor';
import { DuplicateUploadDetector } from './duplicate/duplicate-upload.detector';
import { TransactionRawWriter } from './writers/transaction-raw.writer';
import { ParserFailedRowWriter } from './writers/parser-failed-row.writer';
import { DuplicateResolutionService } from './duplicate/duplicate-resolution.service';
import { ParserJobRetryService } from './jobs/parser-job-retry.service';
import { UploadAutoClassifyService } from './jobs/upload-auto-classify.service';
import { ClosingModule } from '../closing/closing.module';
import { ReconciliationModule } from '../reconciliation/reconciliation.module';

@Module({
  imports: [
    ParsersModule,
    AccountingModule,
    ClosingModule,
    ReconciliationModule,
    forwardRef(() => TransactionsModule),
  ],
  controllers: [UploadsController, TransactionsUploadController],
  providers: [
    UploadsService,
    SupabaseStorageService,
    ParserJobService,
    ParserJobProcessor,
    DuplicateUploadDetector,
    TransactionRawWriter,
    ParserFailedRowWriter,
    DuplicateResolutionService,
    ParserJobRetryService,
    UploadAutoClassifyService,
  ],
  exports: [UploadsService],
})
export class UploadsModule {}
