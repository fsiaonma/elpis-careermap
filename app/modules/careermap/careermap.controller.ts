import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import { BaseController, ConfigService } from '@fsiaonma/elpis/nest';
import type { Response } from 'express';
import { DIMS, DURATIONS, LOOKS, PLACES, WORLD_LIMITS } from '../../contracts/careermap.types';
import { PRIVACY_FULL, PRIVACY_SHORT } from './careermap.share';
import { CareermapService, WorldError } from './careermap.service';

@Controller('api/careermap')
export class CareermapController extends BaseController {
  constructor(
    private readonly service: CareermapService,
    private readonly config: ConfigService,
  ) {
    super();
  }

  @Get('config')
  getConfig() {
    return this.success({
      name: '职途 Careermap',
      llmEnabled: this.service.hasModel(),
      model: this.service.modelName(),
    });
  }

  /** 页面启动时要的全部静态数据 */
  @Get('bootstrap')
  bootstrap() {
    return this.success({
      looks: LOOKS,
      places: PLACES,
      privacy: { short: PRIVACY_SHORT, full: PRIVACY_FULL },
      dims: DIMS,
      durations: DURATIONS,
      limits: WORLD_LIMITS,
      examples: this.config.get('careermap.examples') || [],
      prefetch: this.config.get('careermap.prefetch') === 'none' ? 'none' : 'all',
      cities: this.config.get('careermap.cities') || [],
      bossSearchUrl: this.config.get('careermap.bossSearchUrl') || '',
      llmEnabled: this.service.hasModel(),
      model: this.service.modelName(),
    });
  }

  private wrap<T>(run: () => T) {
    try {
      return this.success(run());
    } catch (err) {
      if (err instanceof WorldError) return this.fail(err.message, err.status);
      throw err;
    }
  }

  @Get('world')
  getWorld(@Query('id') id: string) {
    return this.wrap(() => this.service.getWorld(id));
  }

  /** 只读视图：只有图，没有对话和个人情况 */
  @Get('world/shared')
  getShared(@Query('s') s: string) {
    return this.wrap(() => this.service.shared(s));
  }

  /** 对一个情境表态（能接受 / 有点勉强 / 不行） */
  @Post('world/react')
  react(@Body() body: { id?: string; nodeId?: string; verdict?: string; facet?: number; note?: string }) {
    return this.wrap(() =>
      this.service.react(String(body?.id || ''), String(body?.nodeId || ''), {
        verdict: body?.verdict,
        facet: typeof body?.facet === 'number' ? body.facet : undefined,
        note: body?.note,
      }),
    );
  }

  /** 删除这个世界：文件、分享链接、模型运行记录 */
  @Post('world/delete')
  remove(@Body() body: { id?: string }) {
    return this.wrap(() => this.service.remove(String(body?.id || '')));
  }

  /** 小人走到一个节点：记录位置，并让它的子节点在沙盘上露面 */
  @Post('world/move')
  move(@Body() body: { id?: string; nodeId?: string }) {
    return this.wrap(() => this.service.move(String(body?.id || ''), String(body?.nodeId || '')));
  }

  /** 在一个已经走到的节点下面，按用户写的想法加一条路。返回整个世界 */
  @Post('world/branch')
  async branch(@Body() body: { id?: string; nodeId?: string; idea?: string }) {
    try {
      const world = await this.service.addBranch(String(body?.id || ''), String(body?.nodeId || ''), String(body?.idea || ''));
      return this.success(world);
    } catch (err) {
      if (err instanceof WorldError) return this.fail(err.message, err.status);
      throw err;
    }
  }

  /** 在一个已经走到的节点下面，再加 3 个可能性。返回整个世界 */
  @Post('world/more')
  async more(@Body() body: { id?: string; nodeId?: string }) {
    try {
      return this.success(await this.service.addMore(String(body?.id || ''), String(body?.nodeId || '')));
    } catch (err) {
      if (err instanceof WorldError) return this.fail(err.message, err.status);
      throw err;
    }
  }

  /** 展开一个节点。幂等；生成失败时节点的 status 为 failed，再调一次即重试 */
  @Post('world/expand')
  async expand(@Body() body: { id?: string; nodeId?: string; priority?: boolean; wait?: boolean }) {
    try {
      // 预先生成不等结果：浏览器对同一个站点只有几条连接，几个要等二三十秒的请求会把“走过去”堵在后面
      if (body?.wait === false) {
        const id = String(body?.id || '');
        this.service.expand(id, String(body?.nodeId || ''), false).catch(() => undefined);
        return this.success(this.service.getWorld(id));
      }
      const world = await this.service.expand(
        String(body?.id || ''),
        String(body?.nodeId || ''),
        body?.priority === true,
      );
      return this.success(world);
    } catch (err) {
      if (err instanceof WorldError) return this.fail(err.message, err.status);
      throw err;
    }
  }

  /** 对话（SSE）。事件：world / status / done / error */
  @Post('chat/stream')
  async chatStream(@Body() body: { worldId?: string; text?: string; force?: boolean; nodeId?: string }, @Res() res: Response) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    (res as unknown as { flushHeaders?: () => void }).flushHeaders?.();

    const emit = (event: string, data: unknown) => {
      if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    try {
      // 页面关掉后不中止：这一轮的结果照常保存，重新打开链接还能看到
      await this.service.chat(body || {}, emit);
    } catch (err) {
      emit('error', { message: err instanceof Error ? err.message : '这句话没能处理' });
    } finally {
      if (!res.writableEnded) res.end();
    }
  }

  /** “看 AI 做了什么”：读取一次 Agent 运行的 Trace */
  @Get('trace')
  async trace(@Query('runId') runId: string) {
    const run = await this.service.loadTrace(runId);
    return run ? this.success(run) : this.fail('没有找到这次运行的记录', 404);
  }
}
