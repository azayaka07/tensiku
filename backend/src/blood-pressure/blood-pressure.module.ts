import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/auth.guard.js';
import { BloodPressureController } from './blood-pressure.controller.js';
import { BloodPressureService } from './blood-pressure.service.js';

@Module({
  imports: [JwtModule.register({})],
  controllers: [BloodPressureController],
  providers: [BloodPressureService, JwtAuthGuard],
  exports: [BloodPressureService],
})
export class BloodPressureModule {}
