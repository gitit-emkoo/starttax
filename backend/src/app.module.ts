import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './common/auth/auth.module';
import { PrismaModule } from './common/prisma/prisma.module';
import { CorporationAccessModule } from './common/corporation/corporation-access.module';
import { StateMachineModule } from './common/state-machine/state-machine.module';
import { AccountingModule } from './accounting/accounting.module';
import { TransactionsModule } from './transactions/transactions.module';
import { UploadsModule } from './uploads/uploads.module';
import { ParsersModule } from './parsers/parsers.module';
import { CorporationsModule } from './corporations/corporations.module';
import { UsersModule } from './users/users.module';
import { EmployeesModule } from './employees/employees.module';
import { ClosingModule } from './closing/closing.module';
import { ReconciliationModule } from './reconciliation/reconciliation.module';
import { PayrollModule } from './payroll/payroll.module';
import { WithholdingTaxModule } from './withholding-tax/withholding-tax.module';
import { VatModule } from './vat/vat.module';
import { PaymentStatementModule } from './payment-statement/payment-statement.module';
import { InsuranceTotalSalaryModule } from './insurance-total-salary/insurance-total-salary.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    AuthModule,
    PrismaModule,
    CorporationAccessModule,
    StateMachineModule,
    AccountingModule,
    UsersModule,
    CorporationsModule,
    EmployeesModule,
    TransactionsModule,
    ParsersModule,
    UploadsModule,
    ClosingModule,
    ReconciliationModule,
    PayrollModule,
    WithholdingTaxModule,
    VatModule,
    PaymentStatementModule,
    InsuranceTotalSalaryModule,
  ],
})
export class AppModule {}
