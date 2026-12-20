/* 本机配置 · 由 AI 写入。
   2026-12-14 排查结论：
   - .credentials.yaml 里那个 sk-e9****de94 属于另一个账号，余额 -0.07（欠费），不能用，已移除。
   - 你当前登录的「夏夏」账号余额 ¥84.61，但它唯一的 API key 显示「由 Harness 管理」，值不可见。
   所以这里留空。等你从平台拿到一个可用 key，可以：
     (a) 直接粘到页面「设置」里（存浏览器，优先于本文件），或
     (b) 填到下面 key: '' 里。

   注意：本文件是明文，别把整个文件夹发给别人。 */
window.EN90_CONFIG = {
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-chat',
  key: ''
};