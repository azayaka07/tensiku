import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreateBpRecordDto {
  @IsDateString()
  measuredAt!: string;

  @IsInt()
  @Min(50)
  @Max(300)
  systolic!: number;

  @IsInt()
  @Min(30)
  @Max(200)
  diastolic!: number;

  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(250)
  pulse?: number;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsBoolean()
  hasSevereSymptoms?: boolean;
}
