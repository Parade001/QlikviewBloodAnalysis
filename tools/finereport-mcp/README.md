# FineReport 11.0 Local Debug MCP Server (`finereport-local-debug`)

本工具为本地 FineReport 11.0 报表模板（`.cpt`）提供 **零依赖 Python 3 Stdio MCP Server**，可直接联动本地 `C:\FineReport_11.0` 的真实 Java 报表引擎（`com.fr.main.impl.WorkBook.readStream`）完成离线反序列化真机校验、热部署与日志排错（**无需连接 HANA 数据库，也不与正在运行的设计器/内置 Tomcat 争抢 `finedb` 文件锁**）。

## 已注册的 MCP 配置位置

- 全局配置：[mcp_config.json](file:///C:/Users/mw-evan/.gemini/config/mcp_config.json)
- 服务名称：`finereport-local-debug`
- 传输协议：Stdio JSON-RPC 2.0

## 提供的 5 个本地调试工具

| 工具名 | 用途 |
| :--- | :--- |
| `fr_validate_cpt` | 对单个或全部 `.cpt` 执行双层校验：① 静态 FR11 XML / `<RowHeight>` CDATA / 单元格零重叠 / 参数控件零重叠 / SQL 注入与权限门禁；② **调用本地 FineReport 11.0 JRE 真实执行 `WorkBook.readStream`** 验证全部 Sheet、行列数、单元格数与参数控件反序列化无异常 |
| `fr_deploy_cpts` | 将仓库 `03_高级程序员/帆软CPT报表工程包/*.cpt` 一键同步至 `C:\FineReport_11.0\webapps\webroot\WEB-INF\reportlets\SM_FFI\`，并返回设计器路径与本地预览 URL |
| `fr_server_status` | 检测 `C:\FineReport_11.0` 安装状态、内置 Tomcat 8075 端口连通性及已部署模板列表 |
| `fr_inspect_cpt` | 无需启动 JVM，快速透视指定 `.cpt` 的 Sheet 结构、数据集列表、SQL（可选）与参数面板控件坐标 |
| `fr_read_logs` | 读取本地 FineReport 11 的 `bin/error.log`、`bin/out.log` 或 `logs/fanruan.log` 尾部日志（支持关键字过滤） |
