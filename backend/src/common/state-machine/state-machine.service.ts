import { Injectable } from '@nestjs/common';
import {
  StateEntityType,
  TransactionRaw,
  TransactionStatus,
} from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { CorporationAccessService } from '../corporation/corporation-access.service';
import { TransactionTransitionValidator } from './validators/transaction-transition.validator';
import { TransitionInput, TransitionResult } from './types/state-machine.types';

/**
 * 모든 상태 전이의 단일 진입점 (SSoT).
 * Controller·Service는 status 필드를 직접 수정하지 않는다.
 */
@Injectable()
export class StateMachineService {
  private readonly transactionValidator = new TransactionTransitionValidator();

  constructor(private readonly corporationAccess: CorporationAccessService) {}

  async transition(
    input: TransitionInput,
  ): Promise<TransitionResult<TransactionRaw>> {
    if (input.entityType !== StateEntityType.TRANSACTION_RAW) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '지원하지 않는 엔티티 유형입니다.',
        HttpStatus.BAD_REQUEST,
        { entityType: input.entityType },
      );
    }

    return this.transitionTransaction(input);
  }

  private async transitionTransaction(
    input: TransitionInput,
  ): Promise<TransitionResult<TransactionRaw>> {
    const { tx, entityId, corporationId, toStatus, actorUserId, reason, metadata } =
      input;

    if (!actorUserId) {
      throw new AppException(
        ErrorCodes.UNAUTHORIZED,
        '상태 전이에는 사용자 정보가 필요합니다.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    await this.corporationAccess.assertMember(corporationId, actorUserId, tx);
    await this.corporationAccess.assertTransactionBelongsToCorporation(
      entityId,
      corporationId,
      tx,
    );

    const current = await tx.transactionRaw.findUniqueOrThrow({
      where: { id: entityId },
    });

    if (current.corporationId !== corporationId) {
      throw new AppException(
        ErrorCodes.FORBIDDEN_CORPORATION_ACCESS,
        '거래가 해당 법인에 속하지 않습니다.',
        HttpStatus.FORBIDDEN,
        { transactionId: entityId, corporationId },
      );
    }

    const fromStatus = current.status;

    if (fromStatus === toStatus) {
      return { entity: current, fromStatus, toStatus };
    }

    try {
      this.transactionValidator.validate(fromStatus, toStatus);
    } catch {
      throw new AppException(
        ErrorCodes.INVALID_STATE_TRANSITION,
        '아직 확정되지 않은 데이터는 다음 단계로 이동할 수 없습니다.',
        HttpStatus.CONFLICT,
        { fromStatus, toStatus, transactionId: entityId },
      );
    }

    const updated = await tx.transactionRaw.update({
      where: { id: entityId },
      data: { status: toStatus },
    });

    await tx.stateTransitionLog.create({
      data: {
        corporationId,
        entityType: StateEntityType.TRANSACTION_RAW,
        entityId,
        fromStatus,
        toStatus,
        actorUserId: actorUserId ?? null,
        reason: reason ?? null,
        metadata: metadata ? (metadata as object) : undefined,
      },
    });

    return { entity: updated, fromStatus, toStatus };
  }
}
