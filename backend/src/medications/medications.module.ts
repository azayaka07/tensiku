import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/auth.guard.js';
import { MedicationsController } from './medications.controller.js';
import { MedicationsService } from './medications.service.js';

@Module({
  imports: [JwtModule.register({})],
  controllers: [MedicationsController],
  providers: [MedicationsService, JwtAuthGuard],
  exports: [MedicationsService],
})
export class MedicationsModule {}
