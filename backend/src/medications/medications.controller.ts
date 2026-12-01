import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/auth.guard.js';
import { AdherenceDto } from './dto/adherence.dto.js';
import { CreateMedicationDto } from './dto/create-medication.dto.js';
import { CreateMedicationLogDto } from './dto/create-medication-log.dto.js';
import { UpdateMedicationDto } from './dto/update-medication.dto.js';
import { MedicationsService } from './medications.service.js';

@Controller()
@UseGuards(JwtAuthGuard)
export class MedicationsController {
  constructor(private readonly medications: MedicationsService) {}

  @Post('medications')
  create(
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateMedicationDto,
  ) {
    return this.medications.create(request.user.id, input);
  }

  @Get('medications')
  list(@Req() request: AuthenticatedRequest) {
    return this.medications.list(request.user.id);
  }

  @Patch('medications/:id')
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() input: UpdateMedicationDto,
  ) {
    return this.medications.update(request.user.id, id, input);
  }

  @Delete('medications/:id')
  delete(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.medications.delete(request.user.id, id);
  }

  @Post('medication-logs')
  log(
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateMedicationLogDto,
  ) {
    return this.medications.createLog(request.user.id, input);
  }

  @Get('medication-logs/adherence')
  adherence(
    @Req() request: AuthenticatedRequest,
    @Query() query: AdherenceDto,
  ) {
    return this.medications.adherence(request.user.id, query.range);
  }
}
