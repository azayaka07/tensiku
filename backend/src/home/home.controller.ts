import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/auth.guard.js';
import { MedicationsService } from '../medications/medications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('home')
@UseGuards(JwtAuthGuard)
export class HomeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly medications: MedicationsService,
  ) {}

  @Get()
  async getHome(@Req() request: AuthenticatedRequest) {
    const userId = request.user.id;
    const [latestBloodPressure, todayMedications, adherence] =
      await Promise.all([
        this.prisma.bloodPressureRecord.findFirst({
          where: { userId },
          orderBy: { measuredAt: 'desc' },
        }),
        this.medications.today(userId),
        this.medications.adherence(userId, '7d'),
      ]);
    return {
      latestBloodPressure,
      todayMedications,
      adherence,
      tips: ['Aplikasi ini tidak menggantikan saran dokter atau apoteker.'],
    };
  }
}
