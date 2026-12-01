import { IsIn } from 'class-validator';

export class AdherenceDto {
  @IsIn(['7d', '30d', '3m'])
  range: '7d' | '30d' | '3m' = '7d';
}
