import { Prisma, StateEntityType, TransactionStatus } from '@prisma/client';

export type PrismaTx = Prisma.TransactionClient;

export interface TransitionInput {
  entityType: StateEntityType;
  entityId: string;
  corporationId: string;
  toStatus: TransactionStatus;
  actorUserId?: string;
  reason?: string;
  metadata?: Record<string, unknown>;
  tx: PrismaTx;
}

export interface TransitionResult<T> {
  entity: T;
  fromStatus: string;
  toStatus: string;
}
