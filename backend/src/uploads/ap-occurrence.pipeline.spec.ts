import { readFileSync } from 'fs';
import { join } from 'path';
import { Test, TestingModule } from '@nestjs/testing';
import {
  JournalLineSide,
  ParserJobStatus,
  TransactionProcessingKind,
  TransactionStatus,
  UploadType,
} from '@prisma/client';
import { AppModule } from '../app.module';
import { PrismaService } from '../common/prisma/prisma.service';
import { UploadsService } from './uploads.service';
import { ParserJobProcessor } from './jobs/parser-job.processor';
import { TransactionsReviewService } from '../transactions/transactions-review.service';
import { JournalEntryService } from '../accounting/journal-entry.service';
import { VatStatus } from '@prisma/client';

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

describe('AP D-1 occurrence pipeline (T18a)', () => {
  jest.setTimeout(120000);

  let prisma: PrismaService;
  let uploadsService: UploadsService;
  let processor: ParserJobProcessor;
  let reviewService: TransactionsReviewService;
  let journalEntryService: JournalEntryService;
  let corporationId: string;
  let actorUserId: string;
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
    reviewService = module.get(TransactionsReviewService);
    journalEntryService = module.get(JournalEntryService);

    const user = await prisma.user.upsert({
      where: { authUserId: `ap-d1-test-${runId}` },
      create: {
        authUserId: `ap-d1-test-${runId}`,
        email: `ap-d1-${runId}@test.local`,
      },
      update: {},
    });
    actorUserId = user.id;

    const corp = await prisma.corporation.create({
      data: {
        name: `AP D1 Test ${runId}`,
        members: { create: { userId: actorUserId, role: 'OWNER' } },
      },
    });
    corporationId = corp.id;
  });

  afterAll(async () => {
    await prisma.corporation.delete({ where: { id: corporationId } }).catch(() => undefined);
    await prisma.user.delete({ where: { id: actorUserId } }).catch(() => undefined);
    await prisma.$disconnect();
  });

  async function runTaxUpload(fileName: string, buffer: Buffer) {
    const accepted = await uploadsService.acceptTransactionUpload(
      corporationId,
      actorUserId,
      UploadType.TAX_INVOICE,
      multerFile(fileName, buffer),
    );
    await processor.process(accepted.jobId);
    return accepted;
  }

  it('T18a-1: 세금계산서 업로드 → Vendor + AP_OCCURRENCE + vendorId', async () => {
    await runTaxUpload('tax-invoice-sample.csv', fixture('tax-invoice-sample.csv'));

    const tx = await prisma.transactionRaw.findFirst({
      where: { corporationId, merchantName: '○○임대' },
      include: { vendor: true },
    });

    expect(tx).toBeTruthy();
    expect(tx!.processingKind).toBe(TransactionProcessingKind.AP_OCCURRENCE);
    expect(tx!.vendorId).toBeTruthy();
    expect(tx!.vendor?.businessNumber).toBe('1234567890');
    expect(tx!.vendor?.tradeName).toBe('○○임대');
  });

  it('T18a-2: 동일 사업자번호 재업로드 → 동일 Vendor', async () => {
    await runTaxUpload(
      'tax-invoice-same-vendor.csv',
      fixture('tax-invoice-same-vendor.csv'),
    );

    const vendors = await prisma.vendor.findMany({
      where: { corporationId, businessNumber: '1234567890' },
    });
    expect(vendors).toHaveLength(1);

    const txs = await prisma.transactionRaw.findMany({
      where: {
        corporationId,
        vendorId: vendors[0]!.id,
      },
    });
    expect(txs.length).toBeGreaterThanOrEqual(2);
  });

  it('T18a-5: 사업자번호 누락 → NEED_REVIEW, 전표 없음, Job 성공', async () => {
    const { jobId } = await runTaxUpload(
      'tax-invoice-no-bn.csv',
      fixture('tax-invoice-no-bn.csv'),
    );

    const job = await prisma.parserJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe(ParserJobStatus.COMPLETED);

    const tx = await prisma.transactionRaw.findFirst({
      where: { corporationId, merchantName: '□□호스트' },
      include: { journalEntry: true },
    });

    expect(tx?.status).toBe(TransactionStatus.NEED_REVIEW);
    expect(tx?.vendorId).toBeNull();
    expect(tx?.journalEntry).toBeNull();
  });

  it('T18a-3/4/7: 발생 전표 — 비용+VAT+미지급금, 금지계정 없음, 차대일치', async () => {
    const tx = await prisma.transactionRaw.findFirst({
      where: {
        corporationId,
        merchantName: '○○임대',
        vendorId: { not: null },
      },
    });
    expect(tx).toBeTruthy();

    await prisma.transactionRaw.update({
      where: { id: tx!.id },
      data: {
        accountTitle: '지급임차료',
        subAccountTitle: '사무실임차료',
        vatStatus: VatStatus.DEDUCTIBLE,
        status: TransactionStatus.ACCOUNTING_PROCESSING,
      },
    });

    const refreshed = await prisma.transactionRaw.findUniqueOrThrow({
      where: { id: tx!.id },
    });

    await prisma.$transaction(async (dbTx) => {
      await journalEntryService.createForTransaction(dbTx, refreshed);
      await journalEntryService.markConfirmed(dbTx, refreshed.id);
    });

    const withJournal = await prisma.transactionRaw.findUniqueOrThrow({
      where: { id: tx!.id },
      include: { journalEntry: { include: { lines: true } } },
    });

    const lines = withJournal.journalEntry!.lines;
    const debit = lines
      .filter((l) => l.side === JournalLineSide.DEBIT)
      .reduce((s, l) => s + Number(l.amount), 0);
    const credit = lines
      .filter((l) => l.side === JournalLineSide.CREDIT)
      .reduce((s, l) => s + Number(l.amount), 0);

    expect(debit).toBe(credit);
    expect(lines.some((l) => l.accountTitle === '부가세대급금')).toBe(true);
    expect(lines.some((l) => l.accountTitle === '미지급금')).toBe(true);
    expect(lines.some((l) => l.accountTitle === '가수금')).toBe(false);
    expect(lines.some((l) => l.accountTitle === '보통예금')).toBe(false);

    const payable = lines.find((l) => l.accountTitle === '미지급금');
    expect(payable?.subAccountTitle).toBe('○○임대');
  });

  it('T18a-6: 사업자번호 입력 후 Vendor 연결', async () => {
    const tx = await prisma.transactionRaw.findFirst({
      where: { corporationId, merchantName: '□□호스트' },
    });
    expect(tx).toBeTruthy();

    await reviewService.patchReview(tx!.id, corporationId, actorUserId, {
      businessNumber: '111-22-33333',
    });

    const updated = await prisma.transactionRaw.findUniqueOrThrow({
      where: { id: tx!.id },
      include: { vendor: true },
    });
    expect(updated.vendorId).toBeTruthy();
    expect(updated.vendor?.businessNumber).toBe('1112233333');
  });
});
