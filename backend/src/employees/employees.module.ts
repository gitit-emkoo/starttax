import { Module } from '@nestjs/common';
import { CorporationAccessModule } from '../common/corporation/corporation-access.module';
import { PayrollModule } from '../payroll/payroll.module';
import { EmployeesController } from './employees.controller';
import { EmployeesService } from './employees.service';

@Module({
  imports: [CorporationAccessModule, PayrollModule],
  controllers: [EmployeesController],
  providers: [EmployeesService],
  exports: [EmployeesService],
})
export class EmployeesModule {}
