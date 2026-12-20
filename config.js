/* 默认配置（公开仓库里不放 API Key）。
   API Key 只在浏览器「设置」中填写，保存在这台设备本地。
   默认使用 DeepSeek 的 OpenAI 兼容对话接口；
   朗读/语音识别会使用同一 Key 的 /v1/tools/tts 与 /v1/tools/asr。 */
window.EN90_CONFIG = {
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-chat',
  key: ''
};
