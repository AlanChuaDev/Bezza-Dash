# 朋友发送到车：自己的服务器（免费）

朋友坐在车上时，扫平板右上角（电池旁边）的二维码，就会打开一个网页。在网页里贴上 Google 地图或 Waze 链接、地址或地名，按「发送」。
- 朋友不用装 app，也不用登录。
- 平板会弹卡片，先问你要不要导航，不会自动开始。
- 二维码里的临时码每次开 app 会自动换新。过了有效时间（设置里可以选 2、4、8 或 24 小时）就不能用了。
- 换新码后，旧码马上失效，所以陌生人发不进来。
- 只收文字，不收文件，每个码一小时最多 30 条。
- ntfy 继续当后备。

服务器用 Cloudflare Workers 免费版。每天 10 万次请求，平板一直连着也用不完，不用绑信用卡。

## 一次性设置（大约 10 分钟）

1. **注册 Cloudflare**：到 https://dash.cloudflare.com/sign-up 用电邮注册（免费版）。
2. **启用 workers.dev**：左边菜单「Workers & Pages」，第一次进去会请你取一个子域名，例如 `alanbezza`。随便取一个，记下来。
3. **复制 Account ID**：在「Workers & Pages」页面右边有「Account ID」，按复制。
4. **建一个 API 令牌**：
   - 右上角头像 → My Profile → API Tokens → Create Token；
   - 选「Edit Cloudflare Workers」模板 → Continue to summary → Create Token；
   - 复制那串令牌，它只显示一次。
5. **把两样东西放进 GitHub**：
   - 打开仓库 Settings → Secrets and variables → Actions → New repository secret；
   - 加 `CLOUDFLARE_API_TOKEN`，值是第 4 步的令牌；
   - 加 `CLOUDFLARE_ACCOUNT_ID`，值是第 3 步的 Account ID。
6. **部署**：
   - 打开仓库 Actions → 左边「部署朋友发送服务器」→ Run workflow；
   - 大约 1 分钟后会变绿；
   - 服务器地址是 `https://bezza-relay.你的子域名.workers.dev`。
7. **填进平板**：在平板上打开 设置 → 应用 → 朋友发送到车 → 服务器地址，贴上第 6 步的地址。右上角二维码按钮出现绿点，就是连上了。

令牌和 Account ID 只放在 GitHub Secrets，不要发给别人，也不要贴在聊天里。

## 以后

- 服务器的代码在 `server/worker.js`。改了之后，再按一次第 6 步就好。
- 平板重装或清资料：会自动用一个新的车号，重新扫二维码就行，不会被锁住。
