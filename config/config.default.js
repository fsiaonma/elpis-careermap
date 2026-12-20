module.exports = {
  name: 'elpis-careermap',
  apiSignVerify: {
    whiteList: [
      '/api/careermap/config',
      '/api/careermap/bootstrap',
      '/api/careermap/world',
      '/api/careermap/world/move',
      '/api/careermap/world/expand',
      '/api/careermap/world/branch',
      '/api/careermap/world/more',
      '/api/careermap/world/shared',
      '/api/careermap/world/react',
      '/api/careermap/world/delete',
      '/api/careermap/chat/stream',
      '/api/careermap/trace',
    ],
  },
  careermap: {
    // 预生成：小人停在一个节点时，先把它各个子节点的下一层生成好，往前走一步不用等。
    // all 全部预生成（一个世界的模型调用量约为 none 的三倍）；none 不预生成，每走一步现场生成。
    prefetch: process.env.CAREERMAP_PREFETCH === 'none' ? 'none' : 'all',
    // 对话框下面的示例：只给一个开头，点一下填进输入框，后面由用户自己接着写
    examples: ['我手上有两个 offer', '我想转方向', '我刚被裁', '我在纠结要不要回老家'],
    // Boss 直聘搜索链接模板。{keyword} 和 {city} 会被替换；city 为空时去掉 city 参数。
    bossSearchUrl: 'https://www.zhipin.com/web/geek/job?query={keyword}&city={city}',
    // 城市及其在 Boss 直聘搜索链接里的编码；code 为空时跳转不带城市
    cities: [
      { name: '北京', code: '101010100' },
      { name: '上海', code: '101020100' },
      { name: '广州', code: '101280100' },
      { name: '深圳', code: '101280600' },
      { name: '杭州', code: '101210100' },
      { name: '成都', code: '101270100' },
      { name: '南京', code: '101190100' },
      { name: '武汉', code: '101200100' },
      { name: '西安', code: '101110100' },
      { name: '苏州', code: '101190400' },
      { name: '天津', code: '101030100' },
      { name: '重庆', code: '101040100' },
      { name: '长沙', code: '101250100' },
      { name: '郑州', code: '101180100' },
      { name: '厦门', code: '101230200' },
      { name: '合肥', code: '101220100' },
      { name: '青岛', code: '101120200' },
      { name: '济南', code: '101120100' },
      { name: '东莞', code: '101281600' },
      { name: '佛山', code: '101280800' },
      { name: '其他城市', code: '' },
    ],
  },
  ai: {
    // worldbuilder 提交后校验不过还要重试两次
    runtime: { maxIterations: 6 },
    llm: {
      default: 'qwen',
      models: {
        qwen: {
          provider: 'openai-compatible',
          baseURL: process.env.LLM_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
          model: process.env.LLM_MODEL || 'deepseek-v4.1-flash',
          apiKey: process.env.LLM_API_KEY || '',
        },
      },
    },
  },
};
