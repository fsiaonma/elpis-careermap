// 在线体验在浏览器里直接复用后端的世界规则（careermap.world.ts），它用 Node 的 crypto 生成编号。
// 这里换成浏览器自带的随机数，接口只保留用到的 randomBytes(n).toString('hex')。
export function randomBytes(size) {
  const bytes = new Uint8Array(size);
  globalThis.crypto.getRandomValues(bytes);
  return { toString: () => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') };
}
