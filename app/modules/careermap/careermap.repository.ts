import { Injectable } from '@nestjs/common';
import type { World } from '../../contracts/careermap.types';
import * as store from './careermap.store';

/** 给 Nest 控制器用的存储入口；实际读写在 careermap.store.ts（Skill 也用同一份） */
@Injectable()
export class CareermapRepository {
  saveWorld(world: World) {
    return store.saveWorld(world);
  }

  findWorld(id: string) {
    return store.findWorld(id);
  }
}
