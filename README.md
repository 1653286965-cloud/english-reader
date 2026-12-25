# 外刊精读 · English Reader

为 **iPad Air 7（M3）上的 Safari** 设计的本地优先英语外刊阅读 PWA。它也可以安装到 Mac 的 Safari、Chrome、Edge，以及 Android 等支持 PWA 的手机浏览器。

应用无账号、无广告、无阅读行为追踪。文章库随应用预缓存；笔记、收藏、阅读进度、生词、个人导入与译文缓存保存在当前设备的 IndexedDB。

## 已实现的功能

- **长短篇混合内容库**：保留公开 RSS / Atom 实际提供的全文或摘要，区分“全文精读”和“摘要速读”，并提供短篇（≤179 词）、中篇（180–649 词）、长篇（≥650 词）筛选。
- **来源透明与多元视角**：每篇内容标出来源类型（官方机构、新闻媒体、学术分析、资讯聚合或语言学习）与发布机构所在地区；文章库支持按来源类型和地区筛选，方便交叉比较不同国家与编辑立场。
- **三个阅读模式**：原文、双语、译文。DeepSeek Flash 先还原事件、施事、时间和逻辑关系，再按中文叙事习惯拆分与重排，避免照搬英文从句顺序和堆叠“的”字定语；结果按段缓存并带译文风格版本。早期生成的逐词直译会在阅读页提示“更新译文”，更新后覆盖旧缓存。
- **句子语法解析**：阅读页点“语法”后可直接点击英文句子。面板先显示句子主干与一句话中文直解，展开后按“主干、修饰、逻辑”三类给原句片段着色，并说明修饰对象、时间或因果关系、指代、省略和可能的歧义。只发送当前句、前后相邻句和标题；结果按句子与规则版本缓存在本机，离线可重看已解析句子。AI 解析仅供学习参考。
- **可收起的左侧导航**：桌面和横屏 iPad 可一键收起“今日、文章库”等选择栏，把 236 px 宽度让给正文；收起后左上角保留展开按钮，状态会在下次打开时记住。手机与竖屏布局继续使用底部导航。
- **点词释义**：点任意英文单词即以暖黄色圈出；内置约 2.2 万条常用词离线词典，未收录词或想判断语境义时可调用 DeepSeek。
- **系统英语朗读**：使用 iPadOS / macOS / Windows 浏览器自带英语语音，支持播放、暂停、停止、上一句、下一句、逐句高亮、自动滚动和 `0.5×–2.0×` 语速。
- **阅读笔记**：可记全文笔记，也可在点词后把笔记锚定到原句和单词；支持修改、删除、搜索。
- **Apple Pencil 圈画批注**：打开阅读页的“圈画”后，整篇正文会变成一张连续画布，可用 Apple Pencil 自由涂画、圈重点、画下划线和荧光笔标记，笔迹可以跨过页边、空行和多个段落，不会被限制在单个段落文字框内；也可使用“自动画圈”拖出平滑椭圆，或在正文添加文字标注。笔迹按所经过的段落锚定，收起侧栏、旋转屏幕或增删译文时会跟随正文重新排版。工具栏可调画笔粗细（1–10 px，荧光笔自动加粗），每条笔迹保存自己的粗细，旧笔迹不受后续调节影响。支持四种颜色、橡皮擦、撤销/重做、双指轻点撤销、三指轻点重做和清空。手指使用系统原生滚动，不会误画；Apple Pencil 落笔期间自动禁止页面滚动；桌面端可用鼠标测试。旧版按段落保存的笔迹仍会按当前排版显示并可继续擦除。
- **生词本**：每次点词自动累计查询次数，可标记掌握、移回待复习或删除。
- **个人导入**：直接粘贴全文最可靠；也可通过自己的 Worker 尽力提取公开链接的可读正文。导入内容只留在当前设备。
- **离线与备份**：生产构建会预缓存应用壳、文章库、词典和图标；完整 JSON 备份包含文章、进度、收藏、生词、笔记、圈画笔迹、文字标注、译文和语法解析缓存，不包含 Worker 地址或访问口令。旧版 v1/v2 备份会自动迁移为当前 v3 格式。
- **每日自动更新**：GitHub Actions 每天北京时间约 02:15 和 08:15 两次刷新最近 14 天的公开订阅内容并发布到 GitHub Pages，降低单次定时任务延迟导致的断更风险。

## 内容边界

内置采集器支持以下公开订阅：

- The Guardian：World、Business、Technology、Science、Culture
- The Conversation
- ScienceDaily：Science、Technology、Health、Environment、Society
- UN News
- VOA Learning English
- NASA：主站、Earth、Technology、Humans in Space、Science
- NPR：News、World、Business、Technology、Science、Culture
- BBC World
- Al Jazeera English
- DW World
- France 24

每条内容都保留来源 URL、版权说明与许可标签。采集器不会绕过付费墙，也不会用抓取页面替代来源只通过订阅提供的摘要。某个订阅暂时超时只会被跳过，不会让整次更新失败。

“官方机构”只表示联合国、NASA 等机构发布的自身信息；“新闻媒体”表示有独立编辑团队的公共或商业媒体，并不代表政府官方立场；“学术分析”由学者撰写，侧重背景解释；“资讯聚合”与“语言学习”内容会明确标注，避免把改写摘要或分级英语误当作原始报道。

离线词典改编自 MIT 许可的 [ECDICT](https://github.com/skywind3000/ECDICT)，许可全文见 `public/data/dictionary-license.txt`。

## 本机开发

需要 Node.js 24：

```bash
npm install
npm run dev
```

其他命令：

```bash
npm test          # 单元测试、Worker 核心测试与内容校验
npm run test:e2e  # iPad、手机、桌面 Chromium 端到端测试
npm run build     # TypeScript 检查 + PWA 生产构建
npm run collect   # 刷新 public/data/library.json
```

首次在本机运行端到端测试前，如未安装 Playwright 浏览器：

```bash
npx playwright install chromium
```

在不能下载 Playwright 浏览器的 Windows 机器上，可临时使用系统 Chrome：

```powershell
$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH='C:\Program Files\Google\Chrome\Application\chrome.exe'
npx playwright test
```

## 部署 Cloudflare Worker

DeepSeek API Key 只能作为 Cloudflare Secret 保存，绝不能写入本仓库、GitHub Actions 变量或 iPad 端代码。

1. 登录 Cloudflare，并确认 Workers & Pages 可用。
2. 在本机登录 Wrangler 并创建每日配额 KV：

   ```powershell
   npx wrangler login
   npx wrangler kv namespace create QUOTA --config worker/wrangler.jsonc
   ```

3. 将命令输出的 namespace id 填入 `worker/wrangler.jsonc` 的 `kv_namespaces`：

   ```jsonc
   "kv_namespaces": [{ "binding": "QUOTA", "id": "你的 namespace id" }]
   ```

4. 通过交互提示把两个真实值设置为 Secret。不要在聊天、截图或 Git 中粘贴它们：

   ```powershell
   npx wrangler secret put DEEPSEEK_API_KEY --config worker/wrangler.jsonc
   npx wrangler secret put ACCESS_PASSCODE --config worker/wrangler.jsonc
   ```

5. 部署：

   ```powershell
   npm run worker:deploy
   ```

6. 本项目的 Worker 已部署到 `https://english-reader-relay.reader1653286965.workers.dev`，并已设为 GitHub Actions 的公开变量 `WORKER_URL`。应用设置页会自动预填这个地址，你只需要填入刚才设置的“访问口令”。

Worker 默认限制：

- 每人每天 120 次请求、24 万输入字符；
- 同一个网络出口每 10 分钟最多 24 次请求；
- 单批最多 12 段、2.4 万字符；
- DeepSeek 调用失败时最多重试 3 次；
- 公开链接只允许 HTTP/HTTPS 公网地址，拒绝 localhost、内网 IP、云元数据地址与 URL 内嵌账号密码；
- 最多跟随 4 次重定向，HTML 最大 5 MB。

这些值可在 `worker/wrangler.jsonc` 的 `vars` 中调整。没有绑定 KV 时，本地开发会退回 Worker 内存中的临时计数；线上部署应绑定 KV。

### 本地运行 Worker

复制 `worker/.dev.vars.example` 为 `worker/.dev.vars`，填入仅用于本地开发的测试值，然后：

```bash
npm run worker:dev
```

`.dev.vars` 已被 `.gitignore` 排除。

## 发布 PWA 到 GitHub Pages

仓库的 `.github/workflows/deploy.yml` 会在推送到 `main` 后自动测试、刷新公开订阅、构建并发布静态产物。每日定时任务也会重新发布最新内容。

公开地址：

<https://1653286965-cloud.github.io/english-reader/>

Cloudflare Worker（需先配置下述两个 Secret 才能调用 DeepSeek）：

<https://english-reader-relay.reader1653286965.workers.dev/health>

首次启用时，在 GitHub 仓库的 **Settings → Pages → Build and deployment** 将 Source 设为 **GitHub Actions**。可选地在 **Settings → Secrets and variables → Actions → Variables** 添加 `WORKER_URL`，让新设备打开应用时就预填 Worker 地址；访问口令仍然只在本机填写。

## 在 iPad Air 上安装

1. 用 Safari 打开 GitHub Pages 地址。
2. 点工具栏的“分享”。
3. 选择“添加到主屏幕”，确认添加。
4. 从主屏幕独立窗口打开一次，等待页面加载完成及 Service Worker 激活。
5. 进入“设置”：
   - 导出一次完整备份；
   - 申请“固定本机数据”；
   - 填写自己的 Worker 地址与访问口令；
   - 选择喜欢的系统英语语音和默认语速。

断网后，内容库、离线词典、系统朗读、已保存译文与笔记仍可使用。首次生成译文、重新翻译和 AI 语境释义需要联网。

## 数据与恢复

- 应用不会把笔记、生词、收藏或阅读进度发送到服务器。
- 只有主动点击“生成译文”“AI 语境释义”或某一句话的语法解析时，对应段落、词句或所选句及相邻上下文才会经过你的 Cloudflare Worker 发往 DeepSeek。
- 清除 Safari 网站数据、卸载主屏幕应用或更换设备前，请在设置页导出 JSON 备份。
- 导入备份会先校验版本与字段，再经确认后整份替换学习数据；当前设备的 Worker 地址与访问口令不会被覆盖。
- 备份不包含 DeepSeek API Key，因为应用本身从不接触该 Key。

## 目录

```text
src/                  React 阅读器界面、离线存储与客户端翻译逻辑
public/data/          当前内容库、采集报告与离线词典
scripts/              订阅采集、内容校验、词典构建与图标脚本
worker/src/           Cloudflare Worker 与 DeepSeek/链接提取核心
worker/wrangler.jsonc Worker 配置
e2e/                  iPad、手机、桌面与离线端到端测试
.github/workflows/    测试、每日采集与 GitHub Pages 发布
```

## 已知边界

- RSS 只提供摘要的来源会明确标为“摘要速读”；这不是完整文章。
- 系统英语语音取决于设备已安装的语音包。iPadOS Safari 的语音在首次用户交互后才允许播放。
- 公开链接提取是尽力而为；登录墙、付费墙、非 HTML 页面或反自动化页面会失败，此时应使用“粘贴全文”。
- DeepSeek 译文是学习参考，不是出版方官方译本；重新翻译会覆盖当前文章的已缓存译文。
- 本版本不提供云同步；跨设备迁移请使用 JSON 备份。
