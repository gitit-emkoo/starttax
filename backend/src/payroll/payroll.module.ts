import { Module } from '@nestjs/common';
import { CorporationAccessModule } from '../common/corporation/corporation-access.module';
import { HometaxBreakdownService } from './hometax-breakdown.service';
import { PayrollJournalService } from './journal/payroll-journal.service';
import { PayrollVendorService } from './vendor/payroll-vendor.service';
import { PayrollController } from './payroll.controller';
import { PayrollService } from './payroll.service';
import { RepresentativeEmployeeService } from './representative-employee.service';

@Module({
  imports: [CorporationAccessModule],
  controllers: [PayrollController],
  providers: [
    PayrollService,
    RepresentativeEmployeeService,
    HometaxBreakdownService,
    PayrollJournalService,
    PayrollVendorService,
  ],
  exports: [
    PayrollService,
    RepresentativeEmployeeService,
    PayrollJournalService,
    PayrollVendorService,
  ],
})
export class PayrollModule {}
