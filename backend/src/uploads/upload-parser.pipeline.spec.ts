import { readFileSync } from 'fs';
import { join } from 'path';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ParserJobStatus,
  TransactionStatus,
  UploadType,
} from '@prisma/client';
import { AppModule } from '../app.module';
import { PrismaService } from '../common/prisma/prisma.service';
import { UploadsService } from './uploads.service';
import { ParserJobProcessor } from './jobs/parser-job.processor';
import { TransactionsService } from '../transactions/transactions.service';
import { ErrorCodes } from '../common/errors/error-codes';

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

describe('Upload & Parser pipeline (integration)', () => {
  jest.setTimeout(90000);

  let prisma: PrismaService;
  let uploadsService: UploadsService;
  let processor: ParserJobProcessor;
  let transactionsService: TransactionsService;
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
    transactionsService = module.get(TransactionsService);

    const user = await prisma.user.upsert({
      where: { authUserId: `upload-test-${runId}` },
      create: {
        authUserId: `upload-test-${runId}`,
        email: `upload-${runId}@test.local`,
      },
      update: {},
    });
    actorUserId = user.id;

    const corp = await prisma.corporation.create({
      data: {
        name: `Upload Test ${runId}`,
        members: { create: { userId: actorUserId, role: 'OWNER' } },
      },
    });
    corporationId = corp.id;

    const bank = await prisma.corporationBankAccount.create({
      data: {
        corporationId,
        bankName: '테스트은행',
        accountLast4: '1234',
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
  ) {
    const accepted = await uploadsService.acceptTransactionUpload(
      corporationId,
      actorUserId,
      uploadType,
      multerFile(fileName, buffer),
      uploadType === UploadType.BANK_CSV ? bankAccountId : undefined,
    );
    await processor.process(accepted.jobId);
    return accepted;
  }

  it('card CSV → ParserJob COMPLETED → auto ACCOUNTING_CONFIRMED + journal after upload', async () => {
    const beforeJournal = await prisma.journalEntry.count({
      where: { corporationId },
    });

    const { jobId } = await runUpload(
      UploadType.CARD_CSV,
      'card-sample.csv',
      fixture('card-sample.csv'),
    );

    const job = await prisma.parserJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe(ParserJobStatus.COMPLETED);
    expect(job.parsedRows).toBe(2);

    const txs = await prisma.transactionRaw.findMany({
      where: { corporationId, sourceFileId: job.uploadedFileId },
    });
    expect(txs).toHaveLength(2);
    expect(
      txs.every((t) => t.status === TransactionStatus.ACCOUNTING_CONFIRMED),
    ).toBe(true);
    expect(txs.every((t) => t.accountTitle != null)).toBe(true);

    const afterJournal = await prisma.journalEntry.count({
      where: { corporationId },
    });
    expect(afterJournal).toBe(beforeJournal + 2);
  });

  it('bank CSV → TransactionRaw RAW', async () => {
    const { jobId } = await runUpload(
      UploadType.BANK_CSV,
      'bank-sample.csv',
      fixture('bank-sample.csv'),
    );

    const job = await prisma.parserJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe(ParserJobStatus.COMPLETED);
    expect(job.parsedRows).toBe(2);
  });

  it('bank CSV linked CHECK issuer row → BANK_DUPLICATE_IGNORED', async () => {
    const linkedBank = await prisma.corporationBankAccount.create({
      data: {
        corporationId,
        bankName: '농협은행',
        accountLast4: '4455',
        displayName: '농협통장',
      },
    });

    await prisma.corporationPaymentCard.create({
      data: {
        corporationId,
        cardType: 'CHECK',
        issuerName: 'NH체크',
        issuerKey: 'nh',
        cardNumberLast4: '9831',
        linkedBankAccountId: linkedBank.id,
        isActive: true,
      },
    });

    const bankCsv = Buffer.from(
      '거래일,적요,금액\n2026-05-28,NH체크,-40940\n',
      'utf-8',
    );

    const accepted = await uploadsService.acceptTransactionUpload(
      corporationId,
      actorUserId,
      UploadType.BANK_CSV,
      multerFile('bank-linked-check.csv', bankCsv),
      linkedBank.id,
    );
    await processor.process(accepted.jobId);

    const tx = await prisma.transactionRaw.findFirstOrThrow({
      where: { corporationId, sourceFileId: accepted.uploadId },
      select: { processingKind: true, status: true, merchantName: true },
    });

    expect(tx.merchantName).toBe('NH체크');
    expect(tx.processingKind).toBe('BANK_DUPLICATE_IGNORED');
    expect(tx.status).toBe(TransactionStatus.RAW);
  });

  it('bank CSV deposit row → BANK_DUPLICATE_IGNORED', async () => {
    const linkedBank = await prisma.corporationBankAccount.create({
      data: {
        corporationId,
        bankName: '농협은행',
        accountLast4: '7733',
        displayName: '입금테스트통장',
      },
    });

    const bankCsv = Buffer.from(
      '거래일,적요,출금액,입금액\n2026-05-28,실시간이체,,51372\n',
      'utf-8',
    );

    const accepted = await uploadsService.acceptTransactionUpload(
      corporationId,
      actorUserId,
      UploadType.BANK_CSV,
      multerFile('bank-deposit.csv', bankCsv),
      linkedBank.id,
    );
    await processor.process(accepted.jobId);

    const tx = await prisma.transactionRaw.findFirstOrThrow({
      where: { corporationId, sourceFileId: accepted.uploadId, merchantName: '실시간이체' },
      select: { processingKind: true, status: true, rawPayload: true },
    });

    expect((tx.rawPayload as { __direction?: string }).__direction).toBe(
      'DEPOSIT',
    );
    expect(tx.processingKind).toBe('BANK_DUPLICATE_IGNORED');
    expect(tx.status).toBe(TransactionStatus.RAW);
  });

  it('missing required columns → FILE_PARSE_FAILED', async () => {
    const { jobId } = await runUpload(
      UploadType.CARD_CSV,
      'invalid.csv',
      fixture('invalid-missing-columns.csv'),
    );

    const job = await prisma.parserJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe(ParserJobStatus.FAILED);
    expect((job.errorDetails as { code?: string })?.code).toBe(
      ErrorCodes.FILE_PARSE_FAILED,
    );
  });

  it('duplicate upload → DUPLICATE_CANDIDATE without extra TransactionRaw', async () => {
    const buf = Buffer.from(
      `거래일,가맹점,승인금액\n2026-07-01,DUP-${runId},9999\n`,
      'utf-8',
    );
    const first = await runUpload(UploadType.CARD_CSV, 'dup-a.csv', buf);
    const countAfterFirst = await prisma.transactionRaw.count({
      where: { sourceFileId: first.uploadId },
    });
    expect(countAfterFirst).toBe(1);

    const second = await runUpload(UploadType.CARD_CSV, 'dup-b.csv', buf);
    const job = await prisma.parserJob.findUniqueOrThrow({
      where: { id: second.jobId },
    });
    expect(job.status).toBe(ParserJobStatus.DUPLICATE_CANDIDATE);

    const countSecond = await prisma.transactionRaw.count({
      where: { sourceFileId: second.uploadId },
    });
    expect(countSecond).toBe(0);
  });

  it('after upload completes, parser auto-classify auto-confirms when no question', async () => {
    const buf = Buffer.from(
      '거래일,가맹점,승인금액\n2026-05-10,AWS,50000\n',
      'utf-8',
    );
    const { uploadId } = await runUpload(
      UploadType.CARD_CSV,
      'classify-me.csv',
      buf,
    );

    const tx = await prisma.transactionRaw.findFirstOrThrow({
      where: { sourceFileId: uploadId },
    });

    expect(tx.status).toBe(TransactionStatus.ACCOUNTING_CONFIRMED);
    expect(tx.accountTitle).not.toBeNull();

    const journal = await prisma.journalEntry.findUniqueOrThrow({
      where: { transactionId: tx.id },
      include: { lines: true },
    });
    expect(journal.lines.length).toBeGreaterThanOrEqual(2);
  });
});
