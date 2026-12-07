# mcoi.top 部署与回滚

当前生产站点由 Cloudflare Pages 项目 `mcoi-top` 提供。Pages 在 `main` 上运行 `yarn export`，产物目录是 `out`。迁移从 GitHub 分支 `codex/mcoi-vercel-preview` 验证，生产切换需要站长确认 DNS 变更。

## 目标链路

```mermaid
flowchart LR
    R["GitHub · LZJ-I/NotionNext"] --> V["Vercel · my-notion-next"]
    N["Notion 公开数据库"] --> V
    V --> W["www.mcoi.top"]
    A["mcoi.top"] -->|跳转| W
    N --> P["Cloudflare 图片 Worker"]
    P --> C["cdn.mcoi.top"]
```

Cloudflare 负责 DNS。切换时按 Vercel 项目实际推荐的记录配置根域和 `www`，使用 DNS Only。站点现有 canonical、Sitemap 和 RSS 均使用 `https://www.mcoi.top`。

## Vercel 构建与发布

旧项目 `my-notion-next` 已连接 GitHub，生产分支是 `main`，Node.js 版本为 22。GitHub 预览分支使用 Next.js 原生的 `yarn build`，支持应用的 API Route、ISR 和后台页面。

| 变量 | 用途 |
| --- | --- |
| `NOTION_PAGE_ID` | 站点 Notion 数据库 |
| `API_BASE_URL` | 当前 Pages 使用的 Notion API 地址，Vercel 也从这里读取站点内容 |
| `NEXT_PUBLIC_LINK` | canonical、Sitemap 和 RSS 的主站地址 |
| `NEXT_PUBLIC_THEME`、`NEXT_PUBLIC_LANG` | 沿用现有主题及语言 |
| `NEXT_PUBLIC_COMMENT_ENV_ID` | 现有站点的评论配置 |
| `NEXT_PUBLIC_ALGOLIA_*` | 现有客户端搜索配置 |
| `NEXT_PUBLIC_NOTION_HOST` | 迁移预览分支使用 `https://cdn.mcoi.top`，生产切换时配置同一地址 |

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
- GitHub 预览分支已触发 Vercel 构建。现网 Sitemap 的 53 篇文章路径都出现在预览 Sitemap 中。
- 生产切换前，检查 Vercel 最新 Git 预览的首页、历史文章、404、移动端、RSS 和 Sitemap，并用实际项目记录确认域名和证书。
- Worker 的免费计划有每天 100,000 个请求的账户额度。Vercel 使用 Hobby 计划时，按项目的构建、函数和传输用量核对免费额度。 [Cloudflare Workers 限额](https://developers.cloudflare.com/workers/platform/limits/) · [Vercel Hobby 计划](https://vercel.com/docs/plans/hobby)

## 切换与回滚

待确认的主站 DNS 变更如下。目标记录是 Vercel 为 `my-notion-next` 返回的首选地址。

| 记录 | 当前 | 切换后 |
| --- | --- | --- |
| `mcoi.top` | CNAME 到 `mcoi-top.pages.dev`，Cloudflare 代理，自动 TTL | 两条 A 记录 `216.198.79.1` 和 `64.29.17.1`，DNS Only |
| `www.mcoi.top` | CNAME 到 `mcoi-top.pages.dev`，Cloudflare 代理，自动 TTL | CNAME 到 `e68dae7f6b5dc427.vercel-dns-017.com`，DNS Only |

1. 经站长确认后，准备 Vercel 生产变量，部署已验证的迁移提交。合并到 `main` 前暂停 Pages 自动生产构建，保留现有生产部署作为回滚点。
2. 等 Vercel 生产部署通过验证后，只切换表中的两处 DNS。核查 `mcoi.top` 到 `www.mcoi.top` 的跳转、TLS 和实际内容。Vercel 对普通域名在 DNS 生效后自动申请证书。 [Vercel 证书说明](https://vercel.com/docs/domains/working-with-ssl)
3. 如果主站需要回滚，移除本次新增的根域 A 记录，将根域和 `www` 恢复为备份中的代理 CNAME。Pages 的生产部署可从 `https://ad5833ea.mcoi-top.pages.dev` 核查。
4. 如果图片代理需要回滚，恢复上一 Worker 版本，或把站点的图片入口恢复到原 Notion 地址并重新部署。PicX 图片地址独立于 Worker。
