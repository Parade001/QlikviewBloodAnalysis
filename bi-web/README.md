# bi-web — SMI & FFI Web BI 前端工程

基于 `React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + ECharts + Fuse.js` 实现的 QlikView 原生级 Web BI 前端应用。

## 核心能力

- **7 大主表 + Admin 主数据页签**：`How To`、`Selections`、`Sales`（8 个子视图切换）、`Fiscal Sales`、`Open Orders`（分级汇总 + 无小计平铺双视图，含 `OrderLineTag1/2` 与异常高亮）、`Invoice Search`（Mode B 实时穿透 + 主子表零扇出）、`My Reports`（20 维度自主拖拽排序透视构建器）、`Master Data`（管理员双轨维护）。
- **QlikView 绿-白-灰关联交互引擎**：`Clear / Back / Forward / Lock / Unlock / Bookmarks`，点击灰色冲突项自动检测并清除未锁定冲突维度。
- **双皮肤即时切换**：`经典红白`（100% 复刻 QlikView 视觉记忆）与 `现代商务浅色`。

## 独立运行

```bash
cd bi-web
npm install
npm run dev
```

开发模式下默认将 `/api/*` 代理至 `http://localhost:3100`（`bi-gateway-fastify`）。
