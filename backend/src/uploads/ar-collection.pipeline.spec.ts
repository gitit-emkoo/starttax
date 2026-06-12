import { readFileSync } from 'fs';
import { join } from 'path';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ArCollectionEventStatus,
  ArSettlementKind,
  JournalEntryKind,
  JournalLineSide,
  TaxInvoiceDirection,
  TransactionProcessingKind,
  TransactionStatus,
  UploadType,
  VatStatus,
} from '@prisma/client';
import { AppModule } from '../app.module';
import { PrismaService } from '../common/prisma/prisma.service';
import { UploadsService } from './uploads.service';
import { ParserJobProcessor } from './jobs/parser-job.processor';
import { JournalEntryService } from '../accounting/journal-entry.service';
import { ReconciliationService } from '../reconciliation/reconciliation.service';
import { computeArReceivableBalances } from '../reconciliation/ar-settlement/ar-receivable-balance.util';
import { computeArAdvanceReceivedBalances } from '../reconciliation/ar-settlement/ar-advance-received-balance.util';

function multerFile(
  name: string,
  buffer: Buffer,
  mime = 'text/csv',
): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname: name,
    encoding: '7bit',
    mimetype: mime,
    size: buffer.length,
    buffer,
    destination: '',
    filename: name,
    path: '',
    stream: null as never,
  };
}

describe('AR collection + advance pipeline', () => {
  jest.setTimeout(120000);

  let prisma: PrismaService;
  let uploadsService: UploadsService;
  let processor: ParserJobProcessor;
  let journalEntryService: JournalEntryService;
  let reconciliationService: ReconciliationService;
  let corporationId: string;
  let actorUserId: string;
  let bankAccountId: string;
  const runId = Date.now().toString(36);

  const fixture = (name: string) =>
    readFileSync(join(__dirname, 'fixtures', name));

  beforeAll(async () => {
    process.env.STORAGE_USE_MEMORY = 'true';

    const module: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    prisma = module.get(PrismaService);
    uploadsService = module.get(UploadsService);
    processor = module.get(ParserJobProcessor);
    journalEntryService = module.get(JournalEntryService);
    reconciliationService = module.get(ReconciliationService);

    const user = await prisma.user.upsert({
      where: { authUserId: `ar-advance-test-${runId}` },
      create: {
        authUserId: `ar-advance-test-${runId}`,
        email: `ar-advance-${runId}@test.local`,
      },
      update: {},
    });
    actorUserId = user.id;

    const corp = await prisma.corporation.create({
      data: {
        name: `AR Advance Test ${runId}`,
        members: { create: { userId: actorUserId, role: 'OWNER' } },
      },
    });
    corporationId = corp.id;

    const bank = await prisma.corporationBankAccount.create({
      data: {
        corporationId,
        bankName: '테스트은행',
        accountLast4: '8888',
      },
    });
    bankAccountId = bank.id;
  });

  afterAll(async () => {
    await prisma.corporation
      .delete({ where: { id: corporationId } })
      .catch(() => undefined);
    await prisma.user.delete({ where: { id: actorUserId } }).catch(() => undefined);
    await prisma.$disconnect();
  });

  async function runUpload(
    uploadType: UploadType,
    fileName: string,
    buffer: Buffer,
    options?: { taxInvoiceDirection?: TaxInvoiceDirection },
  ) {
    const accepted = await uploadsService.acceptTransactionUpload(
      corporationId,
      actorUserId,
      uploadType,
      multerFile(fileName, buffer),
      uploadType === UploadType.BANK_CSV ? bankAccountId : undefined,
      undefined,
      options?.taxInvoiceDirection,
    );
    await processor.process(accepted.jobId);
    return accepted;
  }

  async function confirmArOccurrenceJournal(merchantName: string) {
    const tx = await prisma.transactionRaw.findFirstOrThrow({
      where: { corporationId, merchantName },
    });

    await prisma.transactionRaw.update({
      where: { id: tx.id },
      data: {
        accountTitle: '서비스매출',
        subAccountTitle: '플랫폼매출',
        vatStatus: VatStatus.DEDUCTIBLE,
        status: TransactionStatus.ACCOUNTING_PROCESSING,
      },
    });

    const refreshed = await prisma.transactionRaw.findUniqueOrThrow({
      where: { id: tx.id },
    });

    await prisma.$transaction(async (dbTx) => {
      await journalEntryService.createForTransaction(dbTx, refreshed);
      await journalEntryService.markConfirmed(dbTx, refreshed.id);
    });
  }

  it('T-AR19: 매출 발생 → 입금 2건 → 수금 + 선수금 전표·거래처 잔액', async () => {
    await runUpload(
      UploadType.TAX_INVOICE,
      'tax-invoice-ar-advance-sample.csv',
      fixture('tax-invoice-ar-advance-sample.csv'),
      { taxInvoiceDirection: TaxInvoiceDirection.SALES },
    );
    await confirmArOccurrenceJournal('수금테스트고객');

    const { total: arBefore } = await computeArReceivableBalances(
      prisma,
      corporationId,
    );
    expect(arBefore).toBe(550000);

    const bankUpload = await runUpload(
      UploadType.BANK_CSV,
      'bank-ar-advance-double.csv',
      fixture('bank-ar-advance-double.csv'),
    );

    const rows = await prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceFileId: bankUpload.uploadId,
      },
      orderBy: { transactionDate: 'asc' },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]?.processingKind).toBe(
      TransactionProcessingKind.AR_COLLECTION_CANDIDATE,
    );
    expect(rows[1]?.processingKind).toBe(
      TransactionProcessingKind.ADVANCE_RECEIVED_CANDIDATE,
    );

    const collectionEvent = await prisma.arCollectionEvent.findFirstOrThrow({
      where: { bankTransactionId: rows[0]!.id },
    });
    expect(collectionEvent.settlementKind).toBe(ArSettlementKind.AR_COLLECTION);

    await reconciliationService.confirmArCollection(
      collectionEvent.id,
      corporationId,
      actorUserId,
    );

    const { total: arAfterCollection } = await computeArReceivableBalances(
      prisma,
      corporationId,
    );
    expect(arAfterCollection).toBe(0);

    const advanceEvent = await prisma.arCollectionEvent.findFirstOrThrow({
      where: { bankTransactionId: rows[1]!.id },
    });
    expect(advanceEvent.settlementKind).toBe(ArSettlementKind.ADVANCE_RECEIVED);
    expect(advanceEvent.status).toBe(ArCollectionEventStatus.CANDIDATE);

    await reconciliationService.confirmArCollection(
      advanceEvent.id,
      corporationId,
      actorUserId,
    );

    const advanceJournal = await prisma.journalEntry.findFirstOrThrow({
      where: { arCollectionEventId: advanceEvent.id },
      include: { lines: true },
    });
    expect(advanceJournal.entryKind).toBe(JournalEntryKind.AR_SETTLEMENT);
    const accounts = advanceJournal.lines.map((l) => l.accountTitle);
    expect(accounts).toContain('선수금');
    expect(accounts).toContain('보통예금');
    expect(accounts).not.toContain('매출채권');

    const creditAdvance = advanceJournal.lines.find(
      (l) => l.accountTitle === '선수금' && l.side === JournalLineSide.CREDIT,
    );
    expect(Number(creditAdvance?.amount)).toBe(550000);

    const { total: advanceBalance, byVendor } =
      await computeArAdvanceReceivedBalances(prisma, corporationId);
    expect(advanceBalance).toBe(550000);
    expect(byVendor.some((v) => v.tradeName === '수금테스트고객')).toBe(true);
    expect(
      byVendor.find((v) => v.tradeName === '수금테스트고객')?.balance,
    ).toBe(550000);
  });
});
