# bi-gateway-fastify — SMI & FFI Web BI Node.js 后台网关服务

基于 `Node.js 22 + Fastify 5 + TypeScript + Zod + LRU-Cache + ExcelJS` 构建的只读/写双池隔离 BI 网关。

## 填入您的 SAP HANA 连接信息

请直接编辑本目录下的 `.env` 文件（所有 HANA 字段已为您留空）：

```dotenv
HANA_HOST=your-hana-host
HANA_PORT=30015
HANA_DATABASE=HXE
HANA_RO_USER=BI_READONLY_USER
HANA_RO_PASSWORD=your-read-password
HANA_RW_USER=BI_MASTERDATA_USER
HANA_RW_PASSWORD=your-write-password
```

- 当 `HANA_HOST` 留空时，服务自动运行在内置 SMI/FFI 数据镜像模式，所有 API、权限裁剪、成本脱敏与流式 Excel 导出均可直接联调验证。
- 填入真实 HANA 连接信息并安装驱动后（`npm install @sap/hana-client`），服务自动启用读/写双连接池直连 `ADS.V_FR_*` 视图，并在主数据写回时调用 `DW.SP_BUILD_DIM_CALENDAR` 与 `DW.SP_LOAD_DIM_SALES_REP`。
- 配套的 Web 端增补建表脚本位于 `sql/06_WebBI_Delta_Patch.sql`，Nginx 静态分流与反代模板位于 `nginx/bi-dashboard.conf`。

## 独立运行

```bash
cd bi-gateway-fastify
npm install
npm run dev
```
