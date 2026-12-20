// 构建纯静态的在线体验到 docs/demo/。
// GitHub Pages 发布整个 docs/：docs/index.html 是官网，docs/demo/ 是在线体验。
// 用法：npm run demo:build   构建
//       npm run demo:dev     本地预览（http://localhost:9013）
// 示例数据在 demo/worlds/*.json，由 npm run demo:record 用真实模型录制。
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const elpisRoot = fs.realpathSync(path.dirname(require.resolve('@fsiaonma/elpis')));
const fromElpis = (id) => require(require.resolve(id, { paths: [elpisRoot] }));

const vite = fromElpis('vite');
const vuePlugin = fromElpis('@vitejs/plugin-vue');
const vue = vuePlugin.default || vuePlugin;
const depsFallback = require(path.join(elpisRoot, 'app/vite/plugins/elpis-deps-fallback-plugin.js'));
const { baseConfig } = require(path.join(elpisRoot, 'app/vite/config/vite.base.js'));

const demoDir = path.join(root, 'demo');
const docsDir = path.join(root, 'docs');
const outDir = path.join(docsDir, 'demo');

const scenarios = require(path.join(demoDir, 'scenarios.json'));
const missing = scenarios.filter((s) => !fs.existsSync(path.join(demoDir, 'worlds', `${s.id}.json`)));
if (missing.length > 0) {
  console.error(`缺少示例数据：${missing.map((s) => s.id).join('、')}。请先启动服务并运行 npm run demo:record`);
  process.exit(1);
}

// 顶部的「GitHub」链接：没指定就从 git 远程地址推断
function repoUrl() {
  if (process.env.DEMO_REPO_URL) return process.env.DEMO_REPO_URL;
  try {
    const remote = require('child_process')
      .execSync('git remote get-url origin', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
    const m = remote.match(/github\.com[:/]([^/]+)\/(.+?)(?:\.git)?$/);
    if (m) return `https://github.com/${m[1]}/${m[2]}`;
  } catch {
    // 没有远程地址
  }
  return 'https://github.com/fsiaonma/elpis-careermap';
}

// 城市和 Boss 直聘搜索链接沿用正式版的配置
const appConfig = require(path.join(root, 'config/config.default.js')).careermap;

const config = {
  configFile: false,
  root: demoDir,
  base: './', // 相对路径，放在 https://<用户名>.github.io/<仓库名>/demo/ 下也能用
  plugins: [depsFallback(), vue()],
  resolve: {
    extensions: ['.js', '.ts', '.vue', '.less', '.css', '.json'],
    dedupe: baseConfig.resolve.dedupe,
    alias: {
      ...baseConfig.resolve.alias,
      // 世界规则（careermap.world.ts）用 Node 的 crypto 生成编号，浏览器里换成替身
      crypto: path.join(demoDir, 'stubs/crypto.js'),
    },
  },
  define: {
    __DEMO_REPO_URL__: JSON.stringify(repoUrl()),
    __DEMO_CONFIG__: JSON.stringify({ cities: appConfig.cities, bossSearchUrl: appConfig.bossSearchUrl }),
  },
  build: {
    outDir,
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    port: 9013,
    fs: { allow: [root, elpisRoot] },
  },
};

(async () => {
  if (process.argv[2] === 'dev') {
    const server = await vite.createServer(config);
    await server.listen();
    server.printUrls();
    return;
  }
  await vite.build(config);
  // 告诉 GitHub Pages 不要用 Jekyll 处理（否则下划线开头的文件会被忽略）
  fs.writeFileSync(path.join(docsDir, '.nojekyll'), '');
  console.log(`\n在线体验已生成到 ${path.relative(root, outDir)}/`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
