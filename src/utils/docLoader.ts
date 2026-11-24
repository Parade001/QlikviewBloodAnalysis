import readmeOverview from '../../README_QlikView迁帆软交付总览.md?raw';
import readmeP0Strategy from '../../README_P0手工表与数据加载策略全景分析.md?raw';
import codeViewAudit from '../../审核差异.md?raw';
import codeViewSkill from '../../skills/code-view/SKILL.md?raw';
import pm01 from '../../01_项目经理/01_迁移评估与立项方案.md?raw';
import pm02 from '../../01_项目经理/02_完整业务与技术迁移推理图.md?raw';
import dba01 from '../../02_DBA架构师/01_总体迁移架构图与数仓分层设计.md?raw';
import dba02 from '../../02_DBA架构师/02_完整ER图与QVW血缘表关系图.md?raw';
import dba03 from '../../02_DBA架构师/03_数仓建表DDL与帆软宽表查询SQL交付包.md?raw';
import dba04 from '../../02_DBA架构师/SAP_HANA可执行数据库运行脚本包/README_SAP_HANA数据库完整运行操作手册.md?raw';
import dev01 from '../../03_高级程序员/01_帆软标准模板化开发手册.md?raw';
import dev02 from '../../03_高级程序员/02_QlikView脚本转SQL与ETL落地开发指南.md?raw';
import dev03 from '../../03_高级程序员/帆软CPT报表工程包/README_CPT部署与HANA连接填入指南.md?raw';
import analyst01 from '../../04_数据分析师/01_家具制造业务手册与指标口径说明书.md?raw';
import analyst02 from '../../04_数据分析师/02_全量字段映射字典与黄金对账验收手册.md?raw';

export const DELIVERABLE_CONTENT: Record<string, string> = {
  'readme-overview': readmeOverview,
  'readme-p0-strategy': readmeP0Strategy,
  'code-view-audit': codeViewAudit,
  'code-view-skill': codeViewSkill,
  'pm-01': pm01,
  'pm-02': pm02,
  'dba-01': dba01,
  'dba-02': dba02,
  'dba-03': dba03,
  'dba-04': dba04,
  'dev-01': dev01,
  'dev-02': dev02,
  'dev-03': dev03,
  'analyst-01': analyst01,
  'analyst-02': analyst02,
};

export function resolveDeliverableIdFromHref(href: string): string | null {
  const decoded = decodeURIComponent(href).replace(/^\.\//, '');
  if (decoded.includes('README_P0手工表与数据加载策略全景分析')) return 'readme-p0-strategy';
  if (decoded.includes('审核差异')) return 'code-view-audit';
  if (decoded.includes('skills/code-view/SKILL')) return 'code-view-skill';
  if (decoded.includes('01_迁移评估与立项方案')) return 'pm-01';
  if (decoded.includes('02_完整业务与技术迁移推理图')) return 'pm-02';
  if (decoded.includes('01_总体迁移架构图与数仓分层设计')) return 'dba-01';
  if (decoded.includes('02_完整ER图与QVW血缘表关系图')) return 'dba-02';
  if (decoded.includes('03_数仓建表DDL与帆软宽表查询SQL交付包')) return 'dba-03';
  if (decoded.includes('README_SAP_HANA数据库完整运行操作手册')) return 'dba-04';
  if (decoded.includes('01_帆软标准模板化开发手册')) return 'dev-01';
  if (decoded.includes('02_QlikView脚本转SQL与ETL落地开发指南')) return 'dev-02';
  if (decoded.includes('README_CPT部署与HANA连接填入指南')) return 'dev-03';
  if (decoded.includes('01_家具制造业务手册与指标口径说明书')) return 'analyst-01';
  if (decoded.includes('02_全量字段映射字典与黄金对账验收手册')) return 'analyst-02';
  if (decoded.includes('README_QlikView迁帆软交付总览')) return 'readme-overview';
  return null;
}
