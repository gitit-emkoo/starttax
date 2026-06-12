import { Test, TestingModule } from '@nestjs/testing';
import { ReviewAnswerValue, TransactionSourceType, TransactionStatus } from '@prisma/client';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TransactionsService } from '../../transactions/transactions.service';
import { ErrorCodes } from '../../common/errors/error-codes';
import { AppException } from '../../common/errors/app.exception';

/**
 * Supabase DATABASE_URL 연결 필요.
 * 실행: npm test -- classification.pipeline.spec
 */
describe('Classification pipeline (integration)', () => {
  jest.setTimeout(60000);
  let prisma: PrismaService;
  let transactionsService: TransactionsService;
  let corporationId: string;
  let actorUserId: string;
  const runId = Date.now().toString(36);

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    prisma = module.get(PrismaService);
    transactionsService = module.get(TransactionsService);

    const user = await prisma.user.upsert({
      where: { authUserId: `test-pipeline-${runId}` },
      create: {
        authUserId: `test-pipeline-${runId}`,
        email: `pipeline-${runId}@test.local`,
      },
      update: {},
    });
    actorUserId = user.id;

    const corp = await prisma.corporation.create({
      data: {
        name: `Pipeline Test ${runId}`,
        members: {
          create: { userId: actorUserId, role: 'OWNER' },
        },
      },
    });
    corporationId = corp.id;
  });

  afterAll(async () => {
    await prisma.corporation.delete({ where: { id: corporationId } }).catch(() => undefined);
    await prisma.user.delete({ where: { id: actorUserId } }).catch(() => undefined);
    await prisma.$disconnect();
  });

  async function createRaw(merchantName: string) {
    return transactionsService.create(corporationId, actorUserId, {
      transactionDate: '2026-05-01',
      merchantName,
      amount: 100000,
      sourceType: TransactionSourceType.CARD_CSV,
    });
  }

  it('whitelist: AWS → auto-classify → auto journal (3-line VAT)', async () => {
    const tx = await createRaw('AWS');
    const classified = await transactionsService.autoClassify(
      tx.id,
      corporationId,
      actorUserId,
    );
    expect(classified.transaction.status).toBe(TransactionStatus.ACCOUNTING_CONFIRMED);

    const journal = await prisma.journalEntry.findUniqueOrThrow({
      where: { transactionId: tx.id },
      include: { lines: { orderBy: { lineOrder: 'asc' } } },
    });
    expect(journal.lines).toHaveLength(3);
    expect(journal.lines[0]).toMatchObject({
      accountTitle: '지급수수료',
      subAccountTitle: '서버비',
      side: 'DEBIT',
    });
    expect(Number(journal.lines[0].amount)).toBe(90909);
    expect(journal.lines[1]).toMatchObject({
      accountTitle: '부가세대급금',
      subAccountTitle: null,
      side: 'DEBIT',
    });
    expect(Number(journal.lines[1].amount)).toBe(9091);
    expect(journal.lines[2]).toMatchObject({
      accountTitle: '카드미지급금',
      subAccountTitle: null,
      side: 'CREDIT',
    });
    expect(Number(journal.lines[2].amount)).toBe(100000);
  });

  it('greylist: 쿠팡 → question → answer → confirm pipeline', async () => {
    const tx = await transactionsService.create(corporationId, actorUserId, {
      transactionDate: '2026-05-01',
      merchantName: '쿠팡',
      amount: 150_000,
      sourceType: TransactionSourceType.CARD_CSV,
    });
    const classified = await transactionsService.autoClassify(
      tx.id,
      corporationId,
      actorUserId,
    );
    expect(classified.reviewQuestionIds.length).toBeGreaterThan(0);

    const questionId = classified.reviewQuestionIds[0];
    await transactionsService.confirmClassification(tx.id, corporationId, actorUserId, {
      answers: [
        {
          questionId,
          answerValue: ReviewAnswerValue.OFFICE_SUPPLIES,
        },
      ],
    });

    const confirmed = await transactionsService.confirmTransaction(
      tx.id,
      corporationId,
      actorUserId,
      {},
    );
    expect(confirmed.transaction.status).toBe(TransactionStatus.ACCOUNTING_CONFIRMED);
    expect(confirmed.transaction.accountTitle).toBe('소모품비');
  });

  it('forbids confirm from RAW', async () => {
    const tx = await createRaw('TEST RAW');
    try {
      await transactionsService.confirmTransaction(tx.id, corporationId, actorUserId, {});
      fail('expected error');
    } catch (e) {
      const ex = e as AppException;
      expect(ex.getResponse()).toMatchObject({
        success: false,
        error: { code: ErrorCodes.INVALID_STATE_TRANSITION },
      });
    }
  });

  it('forbids confirm from NEED_REVIEW without confirm-classification', async () => {
    const tx = await createRaw('한식당 명동점');
    await prisma.transactionRaw.update({
      where: { id: tx.id },
      data: { amount: 70000 },
    });
    await transactionsService.autoClassify(tx.id, corporationId, actorUserId);
    try {
      await transactionsService.confirmTransaction(tx.id, corporationId, actorUserId, {});
      fail('expected error');
    } catch (e) {
      const ex = e as AppException;
      expect(ex.getResponse()).toMatchObject({
        success: false,
        error: { code: ErrorCodes.CLASSIFICATION_NOT_CONFIRMED },
      });
    }
  });

  it('idempotent confirm does not duplicate journal', async () => {
    const tx = await createRaw('SLACK');
    const classified = await transactionsService.autoClassify(
      tx.id,
      corporationId,
      actorUserId,
    );
    expect(classified.transaction.status).toBe(TransactionStatus.ACCOUNTING_CONFIRMED);
    const second = await transactionsService.confirmTransaction(
      tx.id,
      corporationId,
      actorUserId,
      {},
    );
    expect(second.idempotent).toBe(true);
    const journals = await prisma.journalEntry.findMany({
      where: { transactionId: tx.id },
    });
    expect(journals).toHaveLength(1);
  });
});
