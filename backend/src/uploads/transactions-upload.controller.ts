import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { UploadTransactionDto } from './dto/upload-transaction.dto';
import { UploadsService } from './uploads.service';

@Controller('transactions')
export class TransactionsUploadController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Post('upload')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(SupabaseAuthGuard, CorporationGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 20 * 1024 * 1024 },
    }),
  )
  async upload(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadTransactionDto,
  ) {
    if (!file?.buffer?.length) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        'file 필드가 필요합니다.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const data = await this.uploadsService.acceptTransactionUpload(
      corporationId,
      user.id,
      dto.upload_type,
      file,
      dto.corporation_bank_account_id,
      dto.corporation_payment_card_id,
      dto.tax_invoice_direction,
    );

    return {
      success: true,
      data: {
        uploadId: data.uploadId,
        jobId: data.jobId,
      },
      meta: {},
      message: '파일 업로드가 접수되었습니다. 작업 상태를 polling 해주세요.',
    };
  }
}
