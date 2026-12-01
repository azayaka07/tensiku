import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/auth.guard.js';
import { BloodPressureModule } from '../blood-pressure/blood-pressure.module.js';
import { MedicationsModule } from '../medications/medications.module.js';
import { HomeController } from './home.controller.js';

@Module({
  imports: [JwtModule.register({}), BloodPressureModule, MedicationsModule],
  controllers: [HomeController],
  providers: [JwtAuthGuard],
})
export class HomeModule {}
