import { ReviewAnswerValue, VatStatus } from '@prisma/client';
import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ReviewAnswerItemDto } from './confirm-classification.dto';

export enum ReviewPatchAction {
  CONFIRM_CLASSIFICATION = 'CONFIRM_CLASSIFICATION',
  CONFIRM_ACCOUNTING = 'CONFIRM_ACCOUNTING',
}

export class AttachmentInputDto {
  @IsString()
  storagePath!: string;

  @IsString()
  originalFileName!: string;

  @IsString()
  mimeType!: string;

  @IsOptional()
  fileSize?: number;

  @IsOptional()
  @IsString()
  attachmentType?: 'RECEIPT' | 'OTHER';

  @IsOptional()
  metadata?: Record<string, unknown>;
}

export class ReviewPatchDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  accountTitle?: string;

  @IsOptional()
  @IsEnum(VatStatus)
  vatStatus?: VatStatus;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  memo?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReviewAnswerItemDto)
  answers?: ReviewAnswerItemDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttachmentInputDto)
  attachments?: AttachmentInputDto[];

  @IsOptional()
  @IsString()
  @MaxLength(20)
  businessNumber?: string;

  @IsOptional()
  @IsEnum(ReviewPatchAction)
  action?: ReviewPatchAction;
}
