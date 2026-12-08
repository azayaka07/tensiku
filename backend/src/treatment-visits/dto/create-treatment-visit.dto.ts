import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const treatmentMedicationChanges = [
  'CONTINUED',
  'ADDED',
  'REPLACED',
  'DOSE_INCREASED',
  'DOSE_REDUCED',
  'STOPPED',
] as const;

export type TreatmentMedicationChange =
  (typeof treatmentMedicationChanges)[number];

export class CreateTreatmentVisitMedicationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  strength?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  dosage?: string;

  @IsIn(treatmentMedicationChanges)
  changeType!: TreatmentMedicationChange;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  previousName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  previousDosage?: string;
}

export class CreateTreatmentVisitDto {
  @IsDateString()
  visitedAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  clinic?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  clinician?: string;

  @IsOptional()
  @IsInt()
  @Min(50)
  @Max(300)
  systolic?: number;

  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(200)
  diastolic?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateTreatmentVisitMedicationDto)
  medications!: CreateTreatmentVisitMedicationDto[];
}
