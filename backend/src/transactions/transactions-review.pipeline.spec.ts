import { Test, TestingModule } from '@nestjs/testing';
import {
  ReviewAnswerValue,
  TransactionSourceType,
  TransactionStatus,
  UploadStatus,
  UploadType,
} from '@prisma/client';
import { AppModule } from '../app.module';
import { PrismaService } from '../common/prisma/prisma.service';
import { TransactionsService } from './transactions.service';
import { TransactionsReviewService } from './transactions-review.service';
import { UploadsService } from '../uploads/uploads.service';
import { ParserJobProcessor } from '../uploads/jobs/parser-job.processor';
import { DuplicateResolutionService } from '../uploads/duplicate/duplicate-resolution.service';
import { DuplicateResolution } from '@prisma/client';
import { ErrorCodes } from '../common/errors/error-codes';
import { ReviewPatchAction } from './dto/review-patch.dto';

describe('Transaction review API (integration)', () => {
  jest.setTimeout(120000);

  let prisma: PrismaService;
  let transactionsService: TransactionsService;
  let reviewService: TransactionsReviewService;
  let uploadsService: UploadsService;
  let processor: ParserJobProcessor;
  let duplicateResolution: DuplicateResolutionService;
  let corporationId: string;
  let actorUserId: string;
  const runId = Date.now().toString(36);

  beforeAll(async () => {
    process.env.STORAGE_USE_MEMORY = 'true';

    const module: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    prisma = module.get(PrismaService);
    transactionsService = module.get(TransactionsService);
    reviewService = module.get(TransactionsReviewService);
    uploadsService = module.get(UploadsService);
    processor = module.get(ParserJobProcessor);
    duplicateResolution = module.get(DuplicateResolutionService);

    const user = await prisma.user.upsert({
      where: { authUserId: `review-${runId}` },
      create: {
        authUserId: `review-${runId}`,
        email: `review-${runId}@test.local`,
      },
      update: {},
    });
    actorUserId = user.id;

    const corp = await prisma.corporation.create({
      data: {
        name: `Review ${runId}`,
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

  async function pipelineAutoConfirmed(merchantName = 'AWS') {
    const tx = await transactionsService.create(corporationId, actorUserId, {
      transactionDate: '2026-05-15',
      merchantName,
      amount: 50000,
      sourceType: TransactionSourceType.CARD_CSV,
    });
    const result = await transactionsService.autoClassify(
      tx.id,
      corporationId,
      actorUserId,
    );
    return { txId: tx.id, transaction: result.transaction };
  }

  async function pipelineNeedsReview(merchantName = '한식당 명동점', amount = 70000) {
    const tx = await transactionsService.create(corporationId, actorUserId, {
      transactionDate: '2026-05-15',
      merchantName,
      amount,
      sourceType: TransactionSourceType.CARD_CSV,
    });
    const result = await transactionsService.autoClassify(
      tx.id,
      corporationId,
      actorUserId,
    );
    return { txId: tx.id, transaction: result.transaction };
  }

  it('review list with pagination', async () => {
    const { txId } = await pipelineNeedsReview(`LIST-${runId}`);
    const result = await reviewService.listReview(corporationId, actorUserId, {
      page: 1,
      pageSize: 50,
    });
    expect(result.items.some((i) => i.id === txId)).toBe(true);
    const row = result.items.find((i) => i.id === txId);
    expect(row?.reviewBadge).toBe('NEEDS_CONFIRMATION');
  });

  it('auto-confirmed detail shows ACCOUNTING_COMPLETED badge', async () => {
    const { txId } = await pipelineAutoConfirmed('AWS');
    const detail = await reviewService.getDetail(txId, corporationId, actorUserId);
    expect(detail.transaction.reviewBadge).toBe('ACCOUNTING_COMPLETED');
    expect(detail.flags.editable).toBe(false);
  });

  it('review list includes ACCOUNTING_CONFIRMED below NEED_REVIEW', async () => {
    const { txId: needsId } = await pipelineNeedsReview(`SORT-${runId}`, 150_000);
    const { txId: doneId } = await pipelineAutoConfirmed('SLACK');

    const result = await reviewService.listReview(corporationId, actorUserId, {
      page: 1,
      pageSize: 50,
    });

    expect(result.items.some((i) => i.id === needsId)).toBe(true);
    expect(result.items.some((i) => i.id === doneId)).toBe(true);
    expect(result.meta.accountingCompletedCount).toBeGreaterThan(0);

    const needsIdx = result.items.findIndex((i) => i.id === needsId);
    const doneIdx = result.items.findIndex((i) => i.id === doneId);
    expect(needsIdx).toBeLessThan(doneIdx);
  });

  it('detail includes audit, questions, parser source', async () => {
    const { txId } = await pipelineNeedsReview(`DETAIL-${runId}`);
    const detail = await reviewService.getDetail(txId, corporationId, actorUserId);
    expect(detail.transaction.id).toBe(txId);
    expect(detail.classificationAudits.length).toBeGreaterThan(0);
    expect(detail.flags.editable).toBe(true);
    expect(detail.transaction.reviewBadge).toBe('NEEDS_CONFIRMATION');
  });

  it('PATCH updates account/vat with edit log', async () => {
    const { txId } = await pipelineNeedsReview(`PATCH-${runId}`);
    const result = await reviewService.patchReview(txId, corporationId, actorUserId, {
      accountTitle: '사무용품비',
      vatStatus: 'DEDUCTIBLE',
    });
    expect(result.transaction.accountTitle).toBe('사무용품비');

    const logs = await prisma.transactionReviewEditLog.findMany({
      where: { transactionId: txId },
    });
    expect(logs.some((l) => l.field === 'accountTitle')).toBe(true);
  });

  it('PATCH confirm-accounting one-shot → ACCOUNTING_CONFIRMED + journal', async () => {
    const { txId } = await pipelineNeedsReview('현대아울렛', 150_000);
    const questions = await prisma.transactionReviewQuestion.findMany({
      where: { transactionId: txId },
    });

    const result = await reviewService.patchReview(txId, corporationId, actorUserId, {
      action: ReviewPatchAction.CONFIRM_ACCOUNTING,
      memo: '팀 회식 식대로 처리',
      answers: questions.map((q) => ({
        questionId: q.id,
        answerValue: ReviewAnswerValue.EMPLOYEE_MEAL,
      })),
    });

    expect(result.confirmAccounting).toBe(true);
    expect(result.transaction.status).toBe(TransactionStatus.ACCOUNTING_CONFIRMED);
    if (result.confirmAccounting) {
      expect(result.journalEntryId).toBeTruthy();
    }

    const journal = await prisma.journalEntry.findUniqueOrThrow({
      where: { transactionId: txId },
      include: { lines: true },
    });
    expect(journal.lines.length).toBeGreaterThanOrEqual(2);
  });

  it('PATCH confirm-accounting rejects short memo', async () => {
    const { txId } = await pipelineNeedsReview('한식당');
    const questions = await prisma.transactionReviewQuestion.findMany({
      where: { transactionId: txId },
    });

    await expect(
      reviewService.patchReview(txId, corporationId, actorUserId, {
        action: ReviewPatchAction.CONFIRM_ACCOUNTING,
        memo: '짧음',
        answers: [
          {
            questionId: questions[0].id,
            answerValue: ReviewAnswerValue.EMPLOYEE_MEAL,
          },
        ],
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.REVIEW_MEMO_REQUIRED });
  });

  it('PATCH confirm-classification → USER_CONFIRMED', async () => {
    const { txId } = await pipelineNeedsReview('한식당');
    const questions = await prisma.transactionReviewQuestion.findMany({
      where: { transactionId: txId },
    });
    const result = await reviewService.patchReview(txId, corporationId, actorUserId, {
      action: ReviewPatchAction.CONFIRM_CLASSIFICATION,
      answers: [
        {
          questionId: questions[0].id,
          answerValue: ReviewAnswerValue.EMPLOYEE_MEAL,
        },
      ],
    });
    expect(result.confirmClassification).toBe(true);
    expect(result.transaction.status).toBe(TransactionStatus.USER_CONFIRMED);
  });

  it('blocks PATCH on ACCOUNTING_CONFIRMED', async () => {
    const { txId } = await pipelineAutoConfirmed('AWS');

    const confirmed = await prisma.transactionRaw.findUniqueOrThrow({
      where: { id: txId },
    });
    expect(confirmed.status).toBe(TransactionStatus.ACCOUNTING_CONFIRMED);

    await expect(
      reviewService.patchReview(txId, corporationId, actorUserId, { memo: 'late' }),
    ).rejects.toMatchObject({ code: ErrorCodes.TRANSACTION_NOT_EDITABLE });
  });

  it('duplicate candidate visible in review list', async () => {
    const buf = Buffer.from(
      `거래일,가맹점,승인금액\n2026-09-01,DUPREV-${runId},7777\n`,
      'utf-8',
    );
    const first = await uploadsService.acceptTransactionUpload(
      corporationId,
      actorUserId,
      UploadType.CARD_CSV,
      {
        fieldname: 'file',
        originalname: 'a.csv',
        mimetype: 'text/csv',
        size: buf.length,
        buffer: buf,
      } as Express.Multer.File,
    );
    await processor.process(first.jobId);

    const second = await uploadsService.acceptTransactionUpload(
      corporationId,
      actorUserId,
      UploadType.CARD_CSV,
      {
        fieldname: 'file',
        originalname: 'b.csv',
        mimetype: 'text/csv',
        size: buf.length,
        buffer: buf,
      } as Express.Multer.File,
    );
    await processor.process(second.jobId);

    const list = await reviewService.listReview(corporationId, actorUserId, {
      duplicateRelated: true,
      status: TransactionStatus.RAW,
      page: 1,
      pageSize: 50,
    });
    expect(list.items.length).toBeGreaterThan(0);
    expect(list.items.some((i) => i.sourceType === TransactionSourceType.CARD_CSV)).toBe(
      true,
    );

    await duplicateResolution.resolve(
      second.uploadId,
      corporationId,
      actorUserId,
      DuplicateResolution.KEEP_EXISTING,
    );

    const upload = await prisma.uploadedFile.findUniqueOrThrow({
      where: { id: second.uploadId },
    });
    expect(upload.uploadStatus).toBe(UploadStatus.ARCHIVED);
  });
});
