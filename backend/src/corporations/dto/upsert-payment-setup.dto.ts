import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CorporationCardType } from '@prisma/client';

export class UpsertBankAccountDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  bankName!: string;

  @IsString()
  @Length(4, 4)
  accountLast4!: string;

  @IsOptional()
  @IsString()
  displayName?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpsertPaymentCardDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsEnum(CorporationCardType)
  cardType!: CorporationCardType;

  @IsString()
  issuerName!: string;

  @IsOptional()
  @IsString()
  issuerKey?: string;

  @IsString()
  @Length(4, 4)
  cardNumberLast4!: string;

  @IsOptional()
  @IsString()
  linkedBankAccountId?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpsertPaymentSetupDto {
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => UpsertBankAccountDto)
  bankAccounts!: UpsertBankAccountDto[];

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => UpsertPaymentCardDto)
  cards!: UpsertPaymentCardDto[];
}
