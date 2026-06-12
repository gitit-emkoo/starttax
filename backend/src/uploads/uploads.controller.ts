import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ParserJobStatus } from '@prisma/client';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { ErrorCodes } from '../common/errors/error-codes';
import { UploadsService } from './uploads.service';
import { DuplicateResolutionService } from './duplicate/duplicate-resolution.service';
import { ResolveDuplicateDto } from './dto/resolve-duplicate.dto';
import { ParserJobRetryService } from './jobs/parser-job-retry.service';

@Controller('uploads')
export class UploadsController {
  constructor(
    private readonly uploadsService: UploadsService,
    private readonly duplicateResolution: DuplicateResolutionService,
    private readonly parserJobRetry: ParserJobRetryService,
  ) {}

  @Get('jobs/:jobId')
  @UseGuards(SupabaseAuthGuard, CorporationGuard)
  async getJob(
    @Param('jobId') jobId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const { job, uploadedFile } = await this.uploadsService.getJobStatus(
      jobId,
      corporationId,
      user.id,
    );

    const duplicate =
      job.status === ParserJobStatus.DUPLICATE_CANDIDATE;

    return {
      success: true,
      data: {
        jobId: job.id,
        uploadId: uploadedFile.id,
        status: job.status,
        attemptNumber: job.attemptNumber,
        parsedRows: job.parsedRows,
        failedRows: job.failedRows,
        duplicateUploadCandidate: duplicate,
        duplicateOfUploadId: job.duplicateOfUploadId,
        uploadStatus: uploadedFile.uploadStatus,
        duplicateResolved: Boolean(uploadedFile.duplicateResolvedAt),
        errorCode: duplicate
          ? ErrorCodes.DUPLICATE_UPLOAD_CANDIDATE
          : (job.errorDetails as { code?: string } | null)?.code ?? null,
        errorDetails: job.errorDetails ?? {},
        parserAudit: job.parserAudit ?? {},
        previousAttempts: job.previousAttempts ?? [],
        completedAt: job.completedAt,
        createdAt: job.createdAt,
      },
      meta: {},
      message: null,
    };
  }

  @Get(':uploadId/duplicate-candidate')
  @UseGuards(SupabaseAuthGuard, CorporationGuard)
  async getDuplicateCandidate(
    @Param('uploadId') uploadId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.duplicateResolution.getCandidate(
      uploadId,
      corporationId,
      user.id,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post(':uploadId/resolve-duplicate')
  @UseGuards(SupabaseAuthGuard, CorporationGuard)
  async resolveDuplicate(
    @Param('uploadId') uploadId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ResolveDuplicateDto,
  ) {
    const data = await this.duplicateResolution.resolve(
      uploadId,
      corporationId,
      user.id,
      dto.resolution,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Post('jobs/:jobId/auto-classify')
  @UseGuards(SupabaseAuthGuard, CorporationGuard)
  async autoClassifyJob(
    @Param('jobId') jobId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.uploadsService.autoClassifyForJob(
      jobId,
      corporationId,
      user.id,
    );
    return {
      success: true,
      data,
      meta: {},
      message:
        data.classified > 0
          ? `${data.classified}건이 검토 대기 상태로 전환되었습니다.`
          : null,
    };
  }

  @Post('jobs/:jobId/retry')
  @UseGuards(SupabaseAuthGuard, CorporationGuard)
  async retryJob(
    @Param('jobId') jobId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.parserJobRetry.retry(jobId, corporationId, user.id);
    return {
      success: true,
      data,
      meta: {},
      message: '파싱 작업 재시도가 접수되었습니다.',
    };
  }
}
