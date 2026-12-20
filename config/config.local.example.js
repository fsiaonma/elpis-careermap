// 复制本文件为 config/config.local.js 并填入 API Key（已被 .gitignore 忽略）
//
// 沙盘上的内容（追问、每个节点、突发事件）全部由模型生成，所以必须配置 apiKey。
// 不配置时页面能打开，也能查看别人分享的沙盘，但不能开始新的推演。
//
// 也可以不建 config.local.js，改用环境变量：LLM_API_KEY、LLM_MODEL、LLM_BASE_URL。
//
// 需要稳定的工具调用能力。走到一个节点会调用一次模型（约二三十秒），
// 并预先为眼前的每个选择各调用一次；想省调用次数可设环境变量 CAREERMAP_PREFETCH=none。
// 默认 deepseek-v4.1-flash（百炼 DashScope）。

module.exports = {
  ai: {
    llm: {
      models: {
        qwen: {
          model: 'deepseek-v4.1-flash',
          apiKey: '',
        },
      },
    },
  },
};
