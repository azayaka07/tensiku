import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/auth.guard.js';
import { CreateTreatmentVisitDto } from './dto/create-treatment-visit.dto.js';
import { TreatmentVisitsService } from './treatment-visits.service.js';

@Controller('treatment-visits')
@UseGuards(JwtAuthGuard)
export class TreatmentVisitsController {
  constructor(private readonly visits: TreatmentVisitsService) {}

  @Post()
  create(
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateTreatmentVisitDto,
  ) {
    return this.visits.create(request.user.id, input);
  }

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.visits.list(request.user.id);
  }

  @Delete(':id')
  delete(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.visits.delete(request.user.id, id);
  }
}
