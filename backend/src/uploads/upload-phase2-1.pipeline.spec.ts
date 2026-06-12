import { readFileSync } from 'fs';
import { join } from 'path';
import { Test, TestingModule } from '@nestjs/testing';
import {
  DuplicateResolution,
  ParserJobStatus,
  TransactionStatus,
  UploadStatus,
  UploadType,
} from '@prisma/client';
import { AppModule } from '../app.module';
import { PrismaService } from '../common/prisma/prisma.service';
import { UploadsService } from './uploads.service';
import { ParserJobProcessor } from './jobs/parser-job.processor';
import { DuplicateResolutionService } from './duplicate/duplicate-resolution.service';
import { ParserJobRetryService } from './jobs/parser-job-retry.service';
import { ErrorCodes } from '../common/errors/error-codes';
import { AppException } from '../common/errors/app.exception';

function multerFile(name: string, buffer: Buffer): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname: name,
    encoding: '7bit',
    mimetype: 'text/csv',
    size: buffer.length,
    buffer,
    destination: '',
    filename: name,
    path: '',
    stream: null as never,
  };
}

describe('Upload Phase 2.1 (integration)', () => {
  jest.setTimeout(120000);

  let prisma: PrismaService;
  let uploadsService: UploadsService;
  let processor: ParserJobProcessor;
  let duplicateResolution: DuplicateResolutionService;
  let retryService: ParserJobRetryService;
  let moduleRef: TestingModule;
  let corporationId: string;
  let actorUserId: string;
  const runId = Date.now().toString(36);

  const fixture = (name: string) =>
    readFileSync(join(__dirname, 'fixtures', name));

  beforeAll(async () => {
    process.env.STORAGE_USE_MEMORY = 'true';

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    uploadsService = moduleRef.get(UploadsService);
    processor = moduleRef.get(ParserJobProcessor);
    duplicateResolution = moduleRef.get(DuplicateResolutionService);
    retryService = moduleRef.get(ParserJobRetryService);

    const user = await prisma.user.upsert({
      where: { authUserId: `p21-${runId}` },
      create: {
        authUserId: `p21-${runId}`,
        email: `p21-${runId}@test.local`,
      },
      update: {},
    });
    actorUserId = user.id;

    const corp = await prisma.corporation.create({
      data: {
        name: `P21 ${runId}`,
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

  async function runUpload(uploadType: UploadType, fileName: string, buffer: Buffer) {
    const accepted = await uploadsService.acceptTransactionUpload(
      corporationId,
      actorUserId,
      uploadType,
      multerFile(fileName, buffer),
    );
    await processor.process(accepted.jobId);
    return accepted;
  }

  it('duplicate → KEEP_EXISTING archives new upload', async () => {
    const buf = Buffer.from(
      `거래일,가맹점,승인금액\n2026-08-01,KEEP-${runId},1111\n`,
      'utf-8',
    );
    const first = await runUpload(UploadType.CARD_CSV, 'keep-a.csv', buf);
    const second = await runUpload(UploadType.CARD_CSV, 'keep-b.csv', buf);

    const dupJob = await prisma.parserJob.findUniqueOrThrow({
      where: { id: second.jobId },
    });
    expect(dupJob.status).toBe(ParserJobStatus.DUPLICATE_CANDIDATE);

    await duplicateResolution.resolve(
      second.uploadId,
      corporationId,
      actorUserId,
      DuplicateResolution.KEEP_EXISTING,
    );

    const archived = await prisma.uploadedFile.findUniqueOrThrow({
      where: { id: second.uploadId },
    });
    expect(archived.uploadStatus).toBe(UploadStatus.ARCHIVED);
    expect(archived.duplicateResolvedAt).not.toBeNull();

    const txCount = await prisma.transactionRaw.count({
      where: { sourceFileId: second.uploadId },
    });
    expect(txCount).toBe(0);
  });

  it('duplicate → REPLACE_WITH_NEW replaces existing RAW txs', async () => {
    const buf = Buffer.from(
      `거래일,가맹점,승인금액\n2026-08-02,REP-${runId},2222\n`,
      'utf-8',
    );
    const existing = await runUpload(UploadType.CARD_CSV, 'rep-old.csv', buf);
    const incoming = await runUpload(UploadType.CARD_CSV, 'rep-new.csv', buf);

    await duplicateResolution.resolve(
      incoming.uploadId,
      corporationId,
      actorUserId,
      DuplicateResolution.REPLACE_WITH_NEW,
    );

    const oldFile = await prisma.uploadedFile.findUniqueOrThrow({
      where: { id: existing.uploadId },
    });
    expect(oldFile.uploadStatus).toBe(UploadStatus.REPLACED);

    const oldRawCount = await prisma.transactionRaw.count({
      where: { sourceFileId: existing.uploadId, status: TransactionStatus.RAW },
    });
    expect(oldRawCount).toBe(0);

    const newJob = await prisma.parserJob.findUniqueOrThrow({
      where: { id: incoming.jobId },
    });
    expect([
      ParserJobStatus.COMPLETED,
      ParserJobStatus.COMPLETED_WITH_ERRORS,
    ]).toContain(newJob.status);

    const newTxCount = await prisma.transactionRaw.count({
      where: { sourceFileId: incoming.uploadId },
    });
    expect(newTxCount).toBeGreaterThan(0);
  });

  it('FAILED job retry succeeds', async () => {
    const { jobId } = await runUpload(
      UploadType.CARD_CSV,
      'fail.csv',
      fixture('invalid-missing-columns.csv'),
    );
    let job = await prisma.parserJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe(ParserJobStatus.FAILED);
    expect(job.attemptNumber).toBe(1);

    const goodBuf = Buffer.from(
      `거래일,가맹점,승인금액\n2026-08-03,RETRY-${runId},3333\n`,
      'utf-8',
    );
    const { SupabaseStorageService } = await import('./storage/supabase-storage.service');
    const storage = moduleRef.get(SupabaseStorageService);
    const upload = await prisma.uploadedFile.findUniqueOrThrow({
      where: { id: job.uploadedFileId },
    });
    storage.seedMemory(upload.storagePath, goodBuf);

    const retried = await retryService.retry(jobId, corporationId, actorUserId);
    expect(retried.attemptNumber).toBe(2);

    job = await prisma.parserJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe(ParserJobStatus.COMPLETED);
    expect(Array.isArray(job.previousAttempts)).toBe(true);
  });

  it('COMPLETED job retry is rejected', async () => {
    const { jobId } = await runUpload(
      UploadType.CARD_CSV,
      'done.csv',
      fixture('card-sample.csv'),
    );
    const job = await prisma.parserJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe(ParserJobStatus.COMPLETED);

    await expect(
      retryService.retry(jobId, corporationId, actorUserId),
    ).rejects.toMatchObject({
      code: ErrorCodes.JOB_RETRY_NOT_ALLOWED,
    });
  });

  it('partial row failures → COMPLETED_WITH_ERRORS + ParserFailedRow', async () => {
    const { jobId } = await runUpload(
      UploadType.CARD_CSV,
      'partial.csv',
      fixture('partial-fail.csv'),
    );

    const job = await prisma.parserJob.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe(ParserJobStatus.COMPLETED_WITH_ERRORS);
    expect(job.parsedRows).toBe(2);
    expect(job.failedRows).toBe(1);

    const failed = await prisma.parserFailedRow.findMany({
      where: { parserJobId: jobId },
    });
    expect(failed).toHaveLength(1);
    expect(failed[0].rowNumber).toBe(3);
    expect(failed[0].errorCode).toBe('FILE_PARSE_ROW_FAILED');
  });

  it('DUPLICATE_CANDIDATE job cannot retry', async () => {
    const buf = Buffer.from(
      `거래일,가맹점,승인금액\n2026-08-04,DUPRETRY-${runId},4444\n`,
      'utf-8',
    );
    await runUpload(UploadType.CARD_CSV, 'dr-a.csv', buf);
    const second = await runUpload(UploadType.CARD_CSV, 'dr-b.csv', buf);

    await expect(
      retryService.retry(second.jobId, corporationId, actorUserId),
    ).rejects.toMatchObject({
      code: ErrorCodes.JOB_RETRY_NOT_ALLOWED,
    });
  });

  it('resolved duplicate cannot be resolved again', async () => {
    const buf = Buffer.from(
      `거래일,가맹점,승인금액\n2026-08-05,RES-${runId},5555\n`,
      'utf-8',
    );
    await runUpload(UploadType.CARD_CSV, 'res-a.csv', buf);
    const second = await runUpload(UploadType.CARD_CSV, 'res-b.csv', buf);

    await duplicateResolution.resolve(
      second.uploadId,
      corporationId,
      actorUserId,
      DuplicateResolution.KEEP_EXISTING,
    );

    await expect(
      duplicateResolution.resolve(
        second.uploadId,
        corporationId,
        actorUserId,
        DuplicateResolution.KEEP_EXISTING,
      ),
    ).rejects.toBeInstanceOf(AppException);
  });
});
