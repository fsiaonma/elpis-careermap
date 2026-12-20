/**
 * 前端访问后端的唯一出口。
 */
async function request(url, options) {
  const res = await fetch(url, options);
  let json = null;
  try {
    json = await res.json();
  } catch {
    throw new Error(`接口返回的不是有效数据（HTTP ${res.status}）`);
  }
  if (!json?.success) throw new Error(json?.message || `请求失败（HTTP ${res.status}）`);
  return json.data;
}

const post = (body) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/** 外观、维度、时长、示例 */
export const fetchBootstrap = () => request('/api/careermap/bootstrap');

export const fetchWorld = (id) => request(`/api/careermap/world?id=${encodeURIComponent(id)}`);

/** 小人走到一个节点。返回整个世界 */
export const moveTo = (id, nodeId) => request('/api/careermap/world/move', post({ id, nodeId }));

/**
 * 让一个节点长出后面的路。已经长好就直接返回；正在长就等它长完。
 * priority 为 true 表示用户正在等这个节点。返回整个世界
 */
export const expandNode = (id, nodeId, priority = false) =>
  request('/api/careermap/world/expand', post({ id, nodeId, priority }));

/**
 * 预先生成一个节点后面的路：只是让后端开始做，马上返回，不占着连接等结果。
 * 做好了没有，靠之后再读一次世界来知道。
 */
export const prefetchNode = (id, nodeId) =>
  request('/api/careermap/world/expand', post({ id, nodeId, priority: false, wait: false }));

/** 在一个已经走到的节点下面，按用户写的想法加一条路。返回整个世界 */
export const addMore = (id, nodeId) => request('/api/careermap/world/more', post({ id, nodeId }));
export const addBranch = (id, nodeId, idea) => request('/api/careermap/world/branch', post({ id, nodeId, idea }));

/** 一次 Agent 运行的完整记录 */
export const fetchTrace = (runId) => request(`/api/careermap/trace?runId=${encodeURIComponent(runId)}`);

/**
 * 对话（SSE）。每收到一个事件调用 onEvent(事件名, 数据)。
 * 事件：world（世界的最新样子）/ status（正在做什么）/ done / error
 */
export async function chatStream(body, onEvent) {
  const res = await fetch('/api/careermap/chat/stream', post(body));
  const reader = res.body?.getReader();
  if (!res.ok || !reader) throw new Error(`对话接口不可用（HTTP ${res.status}）`);
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const blocks = buf.split('\n\n');
    buf = blocks.pop() || '';
    for (const block of blocks) {
      let event = 'message';
      let data = '';
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data += line.slice(5).trim();
      }
      if (!data) continue;
      let payload;
      try {
        payload = JSON.parse(data);
      } catch {
        continue; // 半截数据块，跳过
      }
      onEvent(event, payload);
    }
  }
}

/** 对一个情境表态：verdict 为 ok / hard / no，可带最在意的一点（facet 序号）和一句话。返回整个世界 */
export const reactNode = (id, nodeId, body) => request('/api/careermap/world/react', post({ id, nodeId, ...body }));

/** 删除这个世界：文件、分享链接、模型运行记录一起删 */
export const deleteWorld = (id) => request('/api/careermap/world/delete', post({ id }));

/** 只读分享：只有图，没有对话、处境、表态 */
export const fetchShared = (shareId) => request(`/api/careermap/world/shared?s=${encodeURIComponent(shareId)}`);
