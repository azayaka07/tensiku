import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/auth.guard.js';
import { BloodPressureService } from './blood-pressure.service.js';
import { BpSummaryDto } from './dto/bp-summary.dto.js';
import { CreateBpRecordDto } from './dto/create-bp-record.dto.js';
import { ListBpRecordsDto } from './dto/list-bp-records.dto.js';

@Controller('bp-records')
@UseGuards(JwtAuthGuard)
export class BloodPressureController {
  constructor(private readonly records: BloodPressureService) {}

  @Post()
  create(
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateBpRecordDto,
  ) {
    return this.records.create(request.user.id, input);
  }

  @Get('summary')
  summary(@Req() request: AuthenticatedRequest, @Query() query: BpSummaryDto) {
    return this.records.summary(request.user.id, query.range);
  }

  @Get()
  list(@Req() request: AuthenticatedRequest, @Query() query: ListBpRecordsDto) {
    return this.records.list(request.user.id, query.from, query.to);
  }
}
