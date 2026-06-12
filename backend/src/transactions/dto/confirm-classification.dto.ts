import { ReviewAnswerValue, VatStatus } from '@prisma/client';
import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ReviewAnswerItemDto {
  @IsString()
  questionId!: string;

  @IsEnum(ReviewAnswerValue)
  answerValue!: ReviewAnswerValue;
}

export class ConfirmClassificationDto {
  @IsOptional()
  @IsString()
  accountTitle?: string;

  @IsOptional()
  @IsEnum(VatStatus)
  vatStatus?: VatStatus;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReviewAnswerItemDto)
  answers?: ReviewAnswerItemDto[];
}
