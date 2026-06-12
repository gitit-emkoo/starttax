import { readFileSync } from 'fs';
import { join } from 'path';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ApPaymentEventStatus,
  ApSettlementKind,
  JournalEntryKind,
  JournalEntryStatus,
  JournalLineSide,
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
import { ApSettlementService } from '../reconciliation/ap-settlement/ap-settlement.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { computeApPayableBalances } from '../reconciliation/ap-settlement/ap-payable-balance.util';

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

describe('AP D-2 payment settlement pipeline (T18~T23)', () => {
  jest.setTimeout(120000);

  let prisma: PrismaService;
  let uploadsService: UploadsService;
  let processor: ParserJobProcessor;
  let journalEntryService: JournalEntryService;
  let reconciliationService: ReconciliationService;
  let apSettlementService: ApSettlementService;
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
    apSettlementService = module.get(ApSettlementService);

    const user = await prisma.user.upsert({
      where: { authUserId: `ap-d2-test-${runId}` },
      create: {
        authUserId: `ap-d2-test-${runId}`,
        email: `ap-d2-${runId}@test.local`,
      },
      update: {},
    });
    actorUserId = user.id;

    const corp = await prisma.corporation.create({
      data: {
        name: `AP D2 Test ${runId}`,
        members: { create: { userId: actorUserId, role: 'OWNER' } },
      },
    });
    corporationId = corp.id;

    const bank = await prisma.corporationBankAccount.create({
      data: {
        corporationId,
        bankName: '테스트은행',
        accountLast4: '9999',
      },
    });
    bankAccountId = bank.id;
  });

  afterAll(async () => {
    await prisma.corporation.delete({ where: { id: corporationId } }).catch(() => undefined);
    await prisma.user.delete({ where: { id: actorUserId } }).catch(() => undefined);
    await prisma.$disconnect();
  });

  async function runUpload(
    uploadType: UploadType,
    fileName: string,
    buffer: Buffer,
    options?: { forceSkipDuplicate?: boolean },
  ) {
    const accepted = await uploadsService.acceptTransactionUpload(
      corporationId,
      actorUserId,
      uploadType,
      multerFile(fileName, buffer),
      uploadType === UploadType.BANK_CSV ? bankAccountId : undefined,
    );
    if (options?.forceSkipDuplicate) {
      await prisma.uploadedFile.update({
        where: { id: accepted.uploadId },
        data: { forceSkipDuplicate: true },
      });
    }
    await processor.process(accepted.jobId);
    return accepted;
  }

  async function confirmApOccurrenceJournal(merchantName: string) {
    const tx = await prisma.transactionRaw.findFirstOrThrow({
      where: { corporationId, merchantName },
    });

    await prisma.transactionRaw.update({
      where: { id: tx.id },
      data: {
        accountTitle: '지급임차료',
        subAccountTitle: '사무실임차료',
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

  it('T18: 세금계산서 발생 → 통장 지급 confirm → 미지급금 상계, 비용 1회', async () => {
    await runUpload(
      UploadType.TAX_INVOICE,
      'tax-invoice-sample.csv',
      fixture('tax-invoice-sample.csv'),
    );
    await confirmApOccurrenceJournal('○○임대');

    const expenseJournalsBefore = await prisma.journalEntry.count({
      where: {
        corporationId,
        entryKind: { not: JournalEntryKind.AP_SETTLEMENT },
        lines: { some: { accountTitle: '지급임차료' } },
      },
    });
    expect(expenseJournalsBefore).toBe(1);

    const { total: balanceBefore } = await computeApPayableBalances(
      prisma,
      corporationId,
    );
    expect(balanceBefore).toBe(1100000);

    await runUpload(
      UploadType.BANK_CSV,
      'bank-ap-vendor-payment.csv',
      fixture('bank-ap-vendor-payment.csv'),
    );

    const bankTx = await prisma.transactionRaw.findFirstOrThrow({
      where: { corporationId, merchantName: '○○임대', processingKind: TransactionProcessingKind.AP_PAYMENT_CANDIDATE },
    });

    const event = await prisma.apPaymentEvent.findFirstOrThrow({
      where: { bankTransactionId: bankTx.id },
    });
    expect(event.status).toBe(ApPaymentEventStatus.CANDIDATE);

    const candidates = await reconciliationService.listApPaymentCandidates(
      corporationId,
      actorUserId,
      2026,
      6,
    );
    expect(candidates.items.some((i) => i.id === event.id)).toBe(true);

    await reconciliationService.confirmApPayment(
      event.id,
      corporationId,
      actorUserId,
    );

    const settlement = await prisma.journalEntry.findFirstOrThrow({
      where: { apPaymentEventId: event.id },
      include: { lines: true },
    });
    expect(settlement.entryKind).toBe(JournalEntryKind.AP_SETTLEMENT);
    expect(settlement.status).toBe(JournalEntryStatus.CONFIRMED);

    const titles = settlement.lines.map((l) => l.accountTitle);
    expect(titles).toContain('미지급금');
    expect(titles).toContain('보통예금');
    expect(titles).not.toContain('지급임차료');
    expect(titles).not.toContain('부가세대급금');

    const expenseJournalsAfter = await prisma.journalEntry.count({
      where: {
        corporationId,
        lines: { some: { accountTitle: '지급임차료' } },
      },
    });
    expect(expenseJournalsAfter).toBe(1);

    const { total: balanceAfter } = await computeApPayableBalances(
      prisma,
      corporationId,
    );
    expect(balanceAfter).toBe(0);
  });

  it('T18b: 통장 적요=대표자명·금액 전액 일치 → Vendor 상호 매칭 후보', async () => {
    await runUpload(
      UploadType.TAX_INVOICE,
      'tax-invoice-rep-vendor.csv',
      fixture('tax-invoice-rep-vendor.csv'),
    );
    await confirmApOccurrenceJournal('박소정1018');

    await runUpload(
      UploadType.BANK_CSV,
      'bank-ap-rep-name-only.csv',
      fixture('bank-ap-rep-name-only.csv'),
    );

    const bankTx = await prisma.transactionRaw.findFirstOrThrow({
      where: {
        corporationId,
        merchantName: '박나루',
        processingKind: TransactionProcessingKind.AP_PAYMENT_CANDIDATE,
      },
    });
    expect(bankTx.status).toBe(TransactionStatus.RAW);

    const event = await prisma.apPaymentEvent.findFirstOrThrow({
      where: { bankTransactionId: bankTx.id },
      include: { vendor: true },
    });
    expect(event.vendor.tradeName).toBe('박소정1018');
    expect(Number(event.amount)).toBe(606375);
  });

  it('T22b: 기업은행형(적요·기재내용 박나루) 2회 출금 → AP + PREPAID, 거래검토 아님', async () => {
    await runUpload(
      UploadType.TAX_INVOICE,
      'tax-invoice-rep-vendor.csv',
      fixture('tax-invoice-rep-vendor.csv'),
    );
    await confirmApOccurrenceJournal('박소정1018');

    const bankUpload = await runUpload(
      UploadType.BANK_CSV,
      'bank-ibk-baknaru-double.csv',
      fixture('bank-ibk-baknaru-double.csv'),
    );

    const rows = await prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceFileId: bankUpload.uploadId,
      },
      orderBy: { amount: 'asc' },
    });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.merchantName === '박나루')).toBe(true);

    const apRow = rows.find((r) => Number(r.amount) === 606375);
    const prepaidRow = rows.find((r) => Number(r.amount) === 606376);
    expect(apRow?.processingKind).toBe(
      TransactionProcessingKind.AP_PAYMENT_CANDIDATE,
    );
    expect(prepaidRow?.processingKind).toBe(
      TransactionProcessingKind.PREPAID_CANDIDATE,
    );
    expect(apRow?.status).not.toBe(TransactionStatus.NEED_REVIEW);
    expect(prepaidRow?.status).not.toBe(TransactionStatus.NEED_REVIEW);

    const prepaidEvent = await prisma.apPaymentEvent.findFirstOrThrow({
      where: { bankTransactionId: prepaidRow!.id },
      include: { vendor: true },
    });
    expect(prepaidEvent.settlementKind).toBe(ApSettlementKind.PREPAID);
    expect(prepaidEvent.vendor.tradeName).toBe('박소정1018');
  });

  it('T22e: 박나루 606375 동일금액 2회 → AP 1건 + PREPAID 1건', async () => {
    await runUpload(
      UploadType.TAX_INVOICE,
      'tax-invoice-rep-vendor.csv',
      fixture('tax-invoice-rep-vendor.csv'),
    );
    await confirmApOccurrenceJournal('박소정1018');

    const bankUpload = await runUpload(
      UploadType.BANK_CSV,
      'bank-ibk-baknaru-double-same.csv',
      fixture('bank-ibk-baknaru-double-same.csv'),
    );

    const rows = await prisma.transactionRaw.findMany({
      where: { corporationId, sourceFileId: bankUpload.uploadId },
    });
    expect(rows).toHaveLength(2);

    const apRows = rows.filter(
      (r) => r.processingKind === TransactionProcessingKind.AP_PAYMENT_CANDIDATE,
    );
    const prepaidRows = rows.filter(
      (r) => r.processingKind === TransactionProcessingKind.PREPAID_CANDIDATE,
    );
    expect(apRows).toHaveLength(1);
    expect(prepaidRows).toHaveLength(1);
    expect(Number(apRows[0]?.amount)).toBe(606375);
    expect(Number(prepaidRows[0]?.amount)).toBe(606375);
  });

  it('T22d: 세금계산서에 대표자명 없어도 동일 적요 2회 출금 → AP + PREPAID', async () => {
    await runUpload(
      UploadType.TAX_INVOICE,
      'tax-invoice-vendor-no-rep.csv',
      fixture('tax-invoice-vendor-no-rep.csv'),
    );
    await confirmApOccurrenceJournal('박소정1018');

    await runUpload(
      UploadType.BANK_CSV,
      'bank-ibk-baknaru-double.csv',
      fixture('bank-ibk-baknaru-double.csv'),
    );

    const prepaidRow = await prisma.transactionRaw.findFirst({
      where: {
        corporationId,
        processingKind: TransactionProcessingKind.PREPAID_CANDIDATE,
      },
    });
    expect(prepaidRow).not.toBeNull();

    const prepaidEvent = await prisma.apPaymentEvent.findFirst({
      where: {
        corporationId,
        settlementKind: ApSettlementKind.PREPAID,
        status: ApPaymentEventStatus.CANDIDATE,
      },
    });
    expect(prepaidEvent).not.toBeNull();
  });

  it('T22c: 잘못 AP로 잡힌 2건째 출금 → 재분류 시 PREPAID 복구 + 요약에 선지급 건수', async () => {
    await runUpload(
      UploadType.TAX_INVOICE,
      'tax-invoice-rep-vendor.csv',
      fixture('tax-invoice-rep-vendor.csv'),
    );
    await confirmApOccurrenceJournal('박소정1018');

    const bankUpload = await runUpload(
      UploadType.BANK_CSV,
      'bank-ibk-baknaru-double.csv',
      fixture('bank-ibk-baknaru-double.csv'),
      { forceSkipDuplicate: true },
    );

    const prepaidRow = await prisma.transactionRaw.findFirst({
      where: {
        corporationId,
        sourceFileId: bankUpload.uploadId,
        processingKind: TransactionProcessingKind.PREPAID_CANDIDATE,
      },
    });
    expect(prepaidRow).not.toBeNull();

    await prisma.apPaymentEvent.updateMany({
      where: { bankTransactionId: prepaidRow!.id },
      data: { settlementKind: ApSettlementKind.AP_PAYMENT },
    });
    await prisma.transactionRaw.update({
      where: { id: prepaidRow!.id },
      data: { processingKind: TransactionProcessingKind.AP_PAYMENT_CANDIDATE },
    });

    await apSettlementService.classifyApPaymentsForUpload(
      corporationId,
      bankUpload.uploadId,
    );

    const repaired = await prisma.apPaymentEvent.findFirstOrThrow({
      where: { bankTransactionId: prepaidRow!.id },
    });
    const repairedTx = await prisma.transactionRaw.findUniqueOrThrow({
      where: { id: prepaidRow!.id },
    });
    expect(repaired.settlementKind).toBe(ApSettlementKind.PREPAID);
    expect(repairedTx.processingKind).toBe(
      TransactionProcessingKind.PREPAID_CANDIDATE,
    );

    const recon = await reconciliationService.evaluateReconciliationForMonth(
      corporationId,
      2026,
      6,
    );
    expect(recon.unpostedPrepaidCandidateCount).toBeGreaterThanOrEqual(1);
  });

  it('T20: 증빙 없는 통장 출금 → AP 후보 없음, 비용 전표 자동 없음', async () => {
    const journalsBefore = await prisma.journalEntry.count({
      where: { corporationId },
    });

    await runUpload(
      UploadType.BANK_CSV,
      'bank-ap-unknown-vendor.csv',
      fixture('bank-ap-unknown-vendor.csv'),
    );

    const tx = await prisma.transactionRaw.findFirstOrThrow({
      where: { corporationId, merchantName: '알수없는업체' },
    });
    expect(tx.processingKind).toBe(TransactionProcessingKind.EXPENSE_OCCURRENCE);
    expect([TransactionStatus.RAW, TransactionStatus.NEED_REVIEW]).toContain(
      tx.status,
    );

    const apEvent = await prisma.apPaymentEvent.findFirst({
      where: { bankTransactionId: tx.id },
    });
    expect(apEvent).toBeNull();

    const journalsAfter = await prisma.journalEntry.count({
      where: { corporationId },
    });
    expect(journalsAfter).toBe(journalsBefore);
  });

  it('T21: AP_PAYMENT_CANDIDATE 비용 확정 차단', async () => {
    const tx = await prisma.transactionRaw.findFirstOrThrow({
      where: {
        corporationId,
        processingKind: TransactionProcessingKind.AP_PAYMENT_CANDIDATE,
      },
    });

    try {
      await prisma.$transaction(async (dbTx) => {
        await journalEntryService.createForTransaction(dbTx, tx);
      });
      fail('expected SETTLEMENT_NOT_EXPENSE');
    } catch (e) {
      expect(e).toBeInstanceOf(AppException);
      expect((e as AppException).code).toBe(ErrorCodes.SETTLEMENT_NOT_EXPENSE);
    }
  });

  it('T22: byVendor 잔액 = 발생 대변 − 정산 차변', async () => {
    const vendor = await prisma.vendor.findFirstOrThrow({
      where: { corporationId, tradeName: '○○임대' },
    });

    const { byVendor } = await reconciliationService.getApPayableBalance(
      corporationId,
      actorUserId,
    );
    const row = byVendor.find((v) => v.vendorId === vendor.id);
    expect(row?.balance ?? 0).toBe(0);

    const lines = await prisma.journalEntryLine.findMany({
      where: {
        accountTitle: '미지급금',
        subAccountTitle: '○○임대',
        journalEntry: {
          corporationId,
          status: JournalEntryStatus.CONFIRMED,
        },
      },
    });
    const credit = lines
      .filter((l) => l.side === JournalLineSide.CREDIT)
      .reduce((s, l) => s + Number(l.amount), 0);
    const debit = lines
      .filter((l) => l.side === JournalLineSide.DEBIT)
      .reduce((s, l) => s + Number(l.amount), 0);
    expect(credit - debit).toBe(0);
  });

  it('T23: AP 정산 전표 차대 일치', async () => {
    const settlement = await prisma.journalEntry.findFirstOrThrow({
      where: {
        corporationId,
        entryKind: JournalEntryKind.AP_SETTLEMENT,
      },
      include: { lines: true },
    });

    const debit = settlement.lines
      .filter((l) => l.side === JournalLineSide.DEBIT)
      .reduce((s, l) => s + Number(l.amount), 0);
    const credit = settlement.lines
      .filter((l) => l.side === JournalLineSide.CREDIT)
      .reduce((s, l) => s + Number(l.amount), 0);
    expect(debit).toBe(credit);
    expect(debit).toBe(1100000);
  });

  it('T19: 같은 Vendor 2회 출금·미지급 0 → PREPAID_CANDIDATE + 선급금 전표', async () => {
    await runUpload(
      UploadType.TAX_INVOICE,
      'tax-invoice-prepaid-sample.csv',
      fixture('tax-invoice-prepaid-sample.csv'),
    );
    await confirmApOccurrenceJournal('선급테스트상사');

    const bankUpload = await runUpload(
      UploadType.BANK_CSV,
      'bank-ap-prepaid-double.csv',
      fixture('bank-ap-prepaid-double.csv'),
    );

    const rows = await prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceFileId: bankUpload.uploadId,
        merchantName: '선급테스트상사',
      },
      orderBy: { transactionDate: 'asc' },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]?.processingKind).toBe(
      TransactionProcessingKind.AP_PAYMENT_CANDIDATE,
    );
    expect(rows[1]?.processingKind).toBe(
      TransactionProcessingKind.PREPAID_CANDIDATE,
    );

    const prepaidEvent = await prisma.apPaymentEvent.findFirstOrThrow({
      where: {
        corporationId,
        bankTransactionId: rows[1]!.id,
      },
    });
    expect(prepaidEvent.status).toBe(ApPaymentEventStatus.CANDIDATE);
    expect(prepaidEvent.settlementKind).toBe(ApSettlementKind.PREPAID);

    await reconciliationService.confirmApPayment(
      prepaidEvent.id,
      corporationId,
      actorUserId,
    );

    const prepaidJournal = await prisma.journalEntry.findFirstOrThrow({
      where: { apPaymentEventId: prepaidEvent.id },
      include: { lines: true },
    });
    expect(prepaidJournal.entryKind).toBe(JournalEntryKind.AP_SETTLEMENT);
    const accounts = prepaidJournal.lines.map((l) => l.accountTitle);
    expect(accounts).toContain('선급금');
    expect(accounts).toContain('보통예금');
    expect(accounts).not.toContain('미지급금');
  });
});
