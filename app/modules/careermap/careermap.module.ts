import { Module } from '@nestjs/common';
import { CareermapController } from './careermap.controller';
import { CareermapRepository } from './careermap.repository';
import { CareermapService } from './careermap.service';

@Module({
  controllers: [CareermapController],
  providers: [CareermapRepository, CareermapService],
  exports: [CareermapRepository, CareermapService],
})
export class CareermapModule {}
