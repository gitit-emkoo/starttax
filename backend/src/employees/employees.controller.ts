import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { EmployeesService } from './employees.service';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';
import { CorporationGuard } from '../common/guards/corporation.guard';
import { CorporationId } from '../common/decorators/corporation-id.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthUser } from '../common/types/auth-user.type';

@Controller('employees')
@UseGuards(SupabaseAuthGuard, CorporationGuard)
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  async list(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
  ) {
    const data = await this.employeesService.list(corporationId, user.id);
    return { success: true, data, meta: {}, message: null };
  }

  @Post()
  async create(
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateEmployeeDto,
  ) {
    const data = await this.employeesService.create(
      corporationId,
      user.id,
      dto,
    );
    return { success: true, data, meta: {}, message: null };
  }

  @Patch(':id')
  async update(
    @Param('id') employeeId: string,
    @CorporationId() corporationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateEmployeeDto,
  ) {
    const data = await this.employeesService.update(
      employeeId,
      corporationId,
      user.id,
      dto,
    );
    return { success: true, data, meta: {}, message: null };
  }
}
