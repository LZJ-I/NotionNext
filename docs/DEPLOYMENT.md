# mcoi.top 部署与回滚

生产博客由 Vercel 项目 `my-notion-next` 提供。GitHub 仓库 `LZJ-I/NotionNext` 的 `main` 触发生产部署。Cloudflare Pages 的 `mcoi-top` 项目暂停了自动生产构建，现有部署可用于回滚。

## 生产链路

```mermaid
flowchart LR
    R["GitHub · LZJ-I/NotionNext"] --> V["Vercel · my-notion-next"]
    N["Notion 公开数据库"] --> V
    V --> W["www.mcoi.top"]
    A["mcoi.top"] -->|跳转| W
    N --> P["Cloudflare 图片 Worker"]
    P --> C["cdn.mcoi.top"]
```

Cloudflare 负责 DNS，根域和 `www` 使用 NotionNext 指南中的国内加速记录。站点的 canonical、Sitemap 和 RSS 均使用 `https://www.mcoi.top`。 [NotionNext 国内加速指南](https://notionnext.tangly1024.com/user-guide/deploy/vercel-accelerate)

## Vercel 构建与发布

Vercel 使用 Node.js 22 与 Next.js 原生的 `yarn build`，支持 API Route、ISR 和后台页面。迁移预览从 `codex/mcoi-vercel-preview` 构建。

| 变量 | 用途 |
| --- | --- |
| `NOTION_PAGE_ID` | 站点 Notion 数据库 |
| `API_BASE_URL` | 当前 Pages 使用的 Notion API 地址，Vercel 也从这里读取站点内容 |
| `NEXT_PUBLIC_LINK` | canonical、Sitemap 和 RSS 的主站地址 |
| `NEXT_PUBLIC_THEME`、`NEXT_PUBLIC_LANG` | 沿用现有主题及语言 |
| `NEXT_PUBLIC_COMMENT_ENV_ID` | 现有站点的评论配置 |
| `NEXT_PUBLIC_ALGOLIA_*` | 现有客户端搜索配置 |
| `NEXT_PUBLIC_NOTION_HOST` | Notion 图片入口 `https://cdn.mcoi.top` |
| `ALGOLIA_ADMIN_APP_KEY` | Vercel 私有服务端变量，用于搜索索引同步 |

Pages 的 `EXPORT` 环境变量用于静态导出。Vercel 原生构建通过项目的 `yarn build` 设置构建模式。Algolia 管理密钥通过项目的私有变量配置。预览只使用客户端搜索配置，服务端索引同步在管理凭据齐全时才启用。

在 Notion 将文章状态设为 `Published` 后，Vercel 按站点 ISR 配置刷新页面。GitHub 推送触发代码部署。新增插图时，用 Notion 的图片上传功能添加附件。

## 图片 Worker

Worker 的配置位于 `cloudflare/notion-image-proxy/wrangler.toml`。预览与生产分别使用 `mcoi-notion-image-proxy-preview` 和 `mcoi-notion-image-proxy`。

```bash
npx wrangler deploy --config cloudflare/notion-image-proxy/wrangler.toml --env preview
```

独立 Worker 预览地址是 `https://mcoi-notion-image-proxy-preview.3158299835.workers.dev`。正式 Worker 已通过默认环境部署并绑定 `https://cdn.mcoi.top`。绑定前已备份全区 DNS，并替换原先指向 `mcoi.top` 的失效 CNAME。Cloudflare 为自定义域生成了代理记录。

博客输出稳定的 `/image/…` 附件链接。Worker 匿名向 Notion 获取图片，逐次检查重定向的目标，只缓存成功的图片响应。浏览器缓存为一天，边缘缓存为七天。连续用 GET 请求同一图片，检查 `X-Notion-Image-Proxy-Cache`、`Cache-Control` 和 `Content-Type`。不同边缘节点的缓存独立。

更换 Notion 附件通常会产生新 URL。原 URL 的内容确实发生变化时，可在 Cloudflare 按该图片 URL 清理边缘缓存。浏览器可能继续使用原响应直到本地缓存到期。

本轮保留 PicX 外链。切换站点托管和 Worker 后，旧文章仍从原链接加载这些图片。等图片内容迁移完成并核查所有旧文章后，再清理图床依赖。

## 验证与排查

- 本地复现了旧 Vercel 项目的失败。默认 Notion API 返回 403，旧代码把空对象交给 Next.js，随后 `notice`、`categoryOptions` 无法序列化。配置与 Pages 相同的 API 地址后，本地原生构建生成了 99 个静态页面。
- Jest 通过 38 套、207 项测试，Worker 的 3 项独立测试通过。使用现网 Algolia 只读配置搜索 `Matter` 返回了 19 条匹配。
- Worker 预览和正式 CDN 已用现网封面及 Notion 附件分别验证 HTTP 200、图片 MIME 类型和同一节点的缓存命中。正式 CDN 的根路径返回 HTTP 404，HTTPS 证书校验通过。
- GitHub `main` 已触发 Vercel 生产构建。正式站点 53 条旧文章路径均返回 HTTP 200，Sitemap 包含全部旧路径。RSS、后台入口和 404 页面均通过验证。
- 生产构建预检发现首页冷启动 ISR 缺少主题布局和 SEO 元数据。默认主题的全局、首页和文章布局在服务端渲染前注册，SEO 元数据独立于主题布局生成。重新生成后核查标题、canonical 和文章列表。
- 本地生产构建在 1366 像素桌面视口和 390 像素移动视口验证首页及 Matter OTA 文章，均能加载 Notion CDN 图片，浏览器未捕获应用异常。
- 两个主站域名均已签发新证书。大陆直连和日本代理出口分别验证 `www` 返回 HTTP 200、根域通过 HTTP 307 跳转到 `www`。根域跳转保留文章路径。
- 大陆直连对当前主站的 3 次首页请求，中位首字节时间约 0.91 秒，Pages 回滚地址约 1.01 秒。日本代理出口的对应测量约为 0.50 秒和 0.56 秒。
- 本次图片内容迁移 0 张。旧 Pages 的 53 篇文章中识别出 493 个 PicX 图片路径，491 个可通过原镜像访问。`Post-stm32-stdlib` 和 `Post-lanqiaobei` 各有一张旧镜像图返回 403，同路径的 GitHub 原图可访问。
- Vercel 使用现有 Hobby 计划。Cloudflare Workers 免费计划的账户额度为每天 100,000 次请求。额度内预计新增月费为 0，域名续费单独计算。 [Cloudflare Workers 限额](https://developers.cloudflare.com/workers/platform/limits/) · [Vercel Hobby 计划](https://vercel.com/docs/plans/hobby)

## 切换与回滚

主站使用以下 DNS 记录。Cloudflare 对两条记录均使用 DNS Only，TTL 为 60 秒。

| 域名 | Vercel 国内加速记录 | Pages 回滚记录 |
| --- | --- | --- |
| `mcoi.top` | A `76.223.126.88` | CNAME `mcoi-top.pages.dev`，Cloudflare 代理，自动 TTL |
| `www.mcoi.top` | CNAME `cname-china.vercel-dns.com` | CNAME `mcoi-top.pages.dev`，Cloudflare 代理，自动 TTL |

1. 排查主站时，在 Vercel 检查 `main` 对应的部署，再核对表中的两条 DNS 与自定义域名证书。Vercel 对普通域名自动申请和续期证书。切换期间遇到旧证书时，可在 DNS 生效后使用 `vercel certs issue <域名>`，再检查实际入口。 [Vercel 证书说明](https://vercel.com/docs/domains/working-with-ssl)
2. 主站回滚时，移除根域的加速 A 记录，按表格恢复根域和 `www` 的代理 CNAME。等待权威 DNS 生效后核查两个主站域名。 [Pages 回滚部署](https://ad5833ea.mcoi-top.pages.dev/)
3. 图片代理回滚时，恢复上一 Worker 版本，或把站点的图片入口恢复到原 Notion 地址并重新部署。PicX 图片地址独立于 Worker。
