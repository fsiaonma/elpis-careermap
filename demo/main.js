// 在线体验入口：页面代码和正式版是同一份（app/pages/careermap），只是把后端换成了浏览器里的假后端。
// 地址参数：
//   ?example=offer        从头回放这个示例（对话 → 出图）
//   ?example=offer&tour=1 回放之后接着自动演示：小人沿录好的主线一步步走到头
//   不带参数               回放第一个示例
//   ?id= / ?s=            页面自己的参数，接着上次走到的地方 / 只读分享
import boot from '$elpisBoot';
import careermap from '../app/pages/careermap/careermap.vue';
import { BRAND_ICON_URI } from '../app/pages/careermap/brand.js';
import { DEFAULT_SCENARIO, SCENARIOS, installMockApi, loadScenario } from './mock-api.js';
import './demo.css';

const params = new URLSearchParams(location.search);
const resumed = params.get('id') || params.get('s') || '';
const active =
  SCENARIOS.find((s) => s.id === params.get('example')) ||
  SCENARIOS.find((s) => resumed.endsWith(`demo-${s.id}`)) ||
  SCENARIOS.find((s) => s.id === DEFAULT_SCENARIO);
const wantTour = params.get('tour') === '1';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ───────────── 顶部的一条 ───────────── */

const bar = document.createElement('div');
bar.className = 'demo-bar';
bar.innerHTML = `
  <a class="demo-bar__brand" href="../" title="回到官网"><img src="${BRAND_ICON_URI}" alt="" />职途 Careermap</a>
  <span class="demo-bar__tag">在线体验</span>
  <span class="demo-bar__note">没有接入模型：沙盘上的内容是事先用真实模型推演并录下来的示例</span>
  <span class="demo-bar__sp"></span>
  <span class="demo-bar__label">示例</span>
  ${SCENARIOS.map((s) => `<a class="demo-bar__btn${s.id === active.id ? ' on' : ''}" href="?example=${s.id}">${s.label}</a>`).join('')}
  <button type="button" class="demo-bar__btn demo-bar__btn--main" data-tour>▶ 自动演示</button>
  <a class="demo-bar__link" href="../">官网</a>
  <a class="demo-bar__link" href="${__DEMO_REPO_URL__}" rel="noopener noreferrer">GitHub</a>
`;
document.body.appendChild(bar);
const tourBtn = bar.querySelector('[data-tour]');

/* ───────────── 自动演示 ───────────── */

let playing = false;

function stopTour() {
  if (!playing) return;
  playing = false;
  tourBtn.classList.remove('is-playing');
  tourBtn.textContent = '▶ 自动演示';
}

/** 等页面空下来（上一步的请求回来了） */
async function idle(app) {
  while (app.busy.value) await sleep(120);
}

/**
 * 沿录好的主线走：每一步先点开建筑看一眼，再走过去；走进一种日子就按录的时候那样表态。
 * 走到头之后要一张画像。中途用户点了页面任何地方，就停下来交给用户。
 */
async function runTour(app, rec) {
  playing = true;
  tourBtn.classList.add('is-playing');
  const total = rec.tour.length;
  for (let i = 0; i < total && playing; i += 1) {
    const step = rec.tour[i];
    tourBtn.textContent = `■ 演示中 ${i + 1}/${total} · 点这里停下`;
    await idle(app);
    if (step.type === 'move') {
      app.select(step.nodeId);
      await sleep(2200);
      if (!playing) return;
      await app.go(step.nodeId);
      await sleep(2600);
    } else {
      await sleep(1200);
      if (!playing) return;
      await app.react({ nodeId: step.nodeId, verdict: step.verdict, ...(step.facet !== undefined ? { facet: step.facet } : {}) });
      await sleep(1800);
    }
  }
  if (!playing) return;
  await idle(app);
  app.select(null);
  if (rec.portrait) await app.send({ text: '看看我的画像', force: false });
  app.engine.value?.fit(true);
  stopTour();
}

tourBtn.addEventListener('click', () => {
  if (playing) stopTour();
  else location.href = `?example=${active.id}&tour=1`;
});
// 演示途中用户自己动手了（点沙盘、点面板、按键），就停下来
document.addEventListener(
  'pointerdown',
  (e) => {
    if (e.isTrusted && !bar.contains(e.target)) stopTour();
  },
  true,
);
document.addEventListener('keydown', (e) => e.isTrusted && stopTour(), true);

/* ───────────── 启动 ───────────── */

installMockApi();

// 页面装好之后会调用这个函数，把几个操作交出来（见 careermap.vue 的 onMounted）
window.__careermapDemo = async (app) => {
  if (resumed) return;
  try {
    const rec = await loadScenario(active.id);
    await app.send({ text: rec.say, force: false });
    if (wantTour && app.world.value?.stage === 'ready') {
      await sleep(1800);
      await runTour(app, rec);
    }
  } catch (err) {
    console.error(err);
    stopTour();
  }
};

boot(careermap);
