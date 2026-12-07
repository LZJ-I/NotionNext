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
| `NEXT_PUBLIC_NOTION_HOST` | 预览选择 `workers.dev` 实例，生产选择 `https://cdn.mcoi.top` |

Pages 的 `EXPORT` 环境变量用于静态导出。Vercel 原生构建通过项目的 `yarn build` 设置构建模式。Algolia 管理密钥通过项目的私有变量配置。预览只使用客户端搜索配置，服务端索引同步在管理凭据齐全时才启用。

在 Notion 将文章状态设为 `Published` 后，Vercel 按站点 ISR 配置刷新页面。GitHub 推送触发代码部署。新增插图时，用 Notion 的图片上传功能添加附件。

## 图片 Worker

Worker 的配置位于 `cloudflare/notion-image-proxy/wrangler.toml`。预览与生产分别使用 `mcoi-notion-image-proxy-preview` 和 `mcoi-notion-image-proxy`。

```bash
npx wrangler deploy --config cloudflare/notion-image-proxy/wrangler.toml --env preview
```

预览地址是 `https://mcoi-notion-image-proxy-preview.3158299835.workers.dev`。生产部署使用同一配置的默认环境。绑定生产图片域名前，先备份并核对现有 `cdn.mcoi.top` DNS 记录。

博客输出稳定的 `/image/…` 附件链接。Worker 匿名向 Notion 获取图片，逐次检查重定向的目标，只缓存成功的图片响应。浏览器缓存为一天，边缘缓存为七天。连续用 GET 请求同一图片，检查 `X-Notion-Image-Proxy-Cache`、`Cache-Control` 和 `Content-Type`。不同边缘节点的缓存独立。

更换 Notion 附件通常会产生新 URL。原 URL 的内容确实发生变化时，可在 Cloudflare 按该图片 URL 清理边缘缓存。浏览器可能继续使用原响应直到本地缓存到期。

本轮保留 PicX 外链。切换站点托管和 Worker 后，旧文章仍从原链接加载这些图片。等图片内容迁移完成并核查所有旧文章后，再清理图床依赖。

## 验证与排查

- 本地复现了旧 Vercel 项目的失败。默认 Notion API 返回 403，旧代码把空对象交给 Next.js，随后 `notice`、`categoryOptions` 无法序列化。配置与 Pages 相同的 API 地址后，本地原生构建生成了 99 个静态页面。
- Jest 通过 38 套、207 项测试，Worker 的 3 项独立测试通过。使用现网 Algolia 只读配置搜索 `Matter` 返回了 19 条匹配。
- 已部署的 Worker 预览用现网封面和 Notion 附件分别验证了 HTTP 200、图片 MIME 类型以及同一节点的缓存命中。根路径返回 HTTP 404。
- GitHub 预览分支已触发 Vercel 构建。现网 Sitemap 的 53 篇文章路径都出现在预览 Sitemap 中。
- 生产切换前，检查 Vercel 最新 Git 预览的首页、历史文章、404、移动端、RSS 和 Sitemap，并用实际项目记录确认域名和证书。
- Worker 的免费计划有每天 100,000 个请求的账户额度。Vercel 使用 Hobby 计划时，按项目的构建、函数和传输用量核对免费额度。 [Cloudflare Workers 限额](https://developers.cloudflare.com/workers/platform/limits/) · [Vercel Hobby 计划](https://vercel.com/docs/plans/hobby)

## 切换与回滚

1. 确认 Worker 的图片域名和 Vercel 生产候选部署都已验证。保存现有根域、`www` 和图片域名的记录值、代理开关与 TTL。
2. 经站长确认后，按 Vercel 给出的记录切换主站，核查 `mcoi.top` 到 `www.mcoi.top` 的跳转、TLS 和实际内容。
3. 如果主站需要回滚，将根域和 `www` 恢复到备份的 Cloudflare Pages 记录。Pages 的生产部署可从 `https://ad5833ea.mcoi-top.pages.dev` 核查。
4. 如果图片代理需要回滚，恢复上一 Worker 版本，或把站点的图片入口恢复到原 Notion 地址并重新部署。PicX 图片地址独立于 Worker。
