import { VatStatus } from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';
import { isAccountVatAllowed } from '../../accounting/rules/vat.rules';

export function assertAccountVatNotConflict(
  accountTitle: string,
  vatStatus: VatStatus,
  subAccountTitle?: string | null,
): void {
  if (!isAccountVatAllowed(accountTitle, vatStatus, subAccountTitle)) {
    throw new AppException(
      ErrorCodes.VAT_RULE_CONFLICT,
      '이 거래의 부가세 처리 상태가 계정과목 규칙과 맞지 않습니다.',
      HttpStatus.CONFLICT,
      { accountTitle, vatStatus },
    );
  }
}
