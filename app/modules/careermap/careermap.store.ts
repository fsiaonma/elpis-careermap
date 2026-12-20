import * as fs from 'fs';
import * as path from 'path';
import type { World } from '../../contracts/careermap.types';
import { DIMS } from '../../contracts/careermap.types';

/**
 * JSON 文件存储。写成普通模块而不是 Nest 服务，是因为 Skill 不在依赖注入容器里，
 * 也要读同一个世界。CareermapRepository 只是它的一层包装。
 *
 * 生成的世界在 data/worlds/ 下，不提交。
 */

const root = () => path.resolve(process.cwd(), 'data');
const worldDir = () => path.join(root(), 'worlds');

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    throw new Error(`数据文件损坏：${file}（${(err as Error).message}）`);
  }
}

function writeJson(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

/** 仅供测试：丢掉内存缓存，重新从磁盘读 */
export function resetCache() {
  worlds.clear();
  shares = null;
}

/**
 * 早先保存的世界缺少后来加的内容（新的维度、假设），读出来时补齐，
 * 这样旧的分享链接还能打开。
 */
function upgrade(world: World) {
  if (world.brief && !Array.isArray(world.brief.assumptions)) world.brief.assumptions = [];
  for (const node of Object.values(world.nodes || {})) {
    // 上次进程退出时还在生成的节点，当作没生成过
    if (node.status === 'expanding') node.status = 'sealed';
    if (node.basis !== 'told') node.basis = 'guess';
    for (const d of DIMS) {
      if (typeof node.state[d.id] !== 'number') node.state[d.id] = 3;
    }
  }
}

const safeId = (id: string) => String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');

/**
 * 世界在内存里只有一份对象。同一个世界可能同时有几个节点在生成，
 * 它们都改这同一个对象再保存，不会互相覆盖。
 */
const worlds = new Map<string, World>();

/** 分享编号到世界编号的对应 */
const shareFile = () => path.join(root(), 'shares.json');
let shares: Record<string, string> | null = null;
function shareIndex(): Record<string, string> {
  if (!shares) shares = readJson<Record<string, string>>(shareFile(), {});
  return shares;
}

export function saveWorld(world: World): World {
  world.updatedAt = new Date().toISOString();
  worlds.set(world.id, world);
  writeJson(path.join(worldDir(), `${safeId(world.id)}.json`), world);
  if (world.shareId && shareIndex()[world.shareId] !== world.id) {
    shareIndex()[world.shareId] = world.id;
    writeJson(shareFile(), shareIndex());
  }
  return world;
}

/** 按分享编号找世界。只用于生成只读视图，调用方不能把整个世界交出去 */
export function findByShare(shareId: string): World | null {
  const id = shareIndex()[safeId(shareId)];
  return id ? findWorld(id) : null;
}

const traceDir = () => path.resolve(process.cwd(), '.elpis', 'trace');

/**
 * 删除一个世界：世界文件、内存里的对象、分享索引，以及它所有模型运行的 Trace
 * （Trace 里有完整的输入，包括对话和处境）。返回删掉的 Trace 数。
 */
export function deleteWorld(id: string): { found: boolean; traces: number } {
  const world = findWorld(id);
  if (!world) return { found: false, traces: 0 };
  let traces = 0;
  for (const run of world.runIds) {
    const file = path.join(traceDir(), `${safeId(run.runId)}.json`);
    try {
      fs.unlinkSync(file);
      traces += 1;
    } catch {
      // 已经不在了
    }
  }
  try {
    fs.unlinkSync(path.join(worldDir(), `${safeId(world.id)}.json`));
  } catch {
    // 已经不在了
  }
  worlds.delete(world.id);
  if (world.shareId && shareIndex()[world.shareId]) {
    delete shareIndex()[world.shareId];
    writeJson(shareFile(), shareIndex());
  }
  return { found: true, traces };
}

export function findWorld(id: string): World | null {
  const safe = safeId(id);
  if (!safe) return null;
  const hit = worlds.get(safe);
  if (hit) return hit;
  const world = readJson<World | null>(path.join(worldDir(), `${safe}.json`), null);
  if (!world?.id) return null;
  upgrade(world);
  worlds.set(world.id, world);
  return world;
}
