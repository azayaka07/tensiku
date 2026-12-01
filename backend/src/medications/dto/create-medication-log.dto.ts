import { IsDateString, IsIn, IsString } from 'class-validator';

export class CreateMedicationLogDto {
  @IsString()
  medicationId!: string;

  @IsDateString()
  scheduledAt!: string;

  @IsIn(['TAKEN', 'MISSED'])
  status!: 'TAKEN' | 'MISSED';
}
