import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/auth.guard.js';
import { TreatmentVisitsController } from './treatment-visits.controller.js';
import { TreatmentVisitsService } from './treatment-visits.service.js';

@Module({
  imports: [JwtModule.register({})],
  controllers: [TreatmentVisitsController],
  providers: [TreatmentVisitsService, JwtAuthGuard],
})
export class TreatmentVisitsModule {}
