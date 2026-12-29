# 公司目录扩充记录

## 数据来源与覆盖范围

2026-12-12 从深圳证券交易所[上市公司列表](https://www.szse.cn/market/product/stock/list/index.html)下载[主板和创业板 A 股名录](https://www.szse.cn/api/report/ShowReport?SHOWTYPE=xlsx&CATALOGID=1110&TABKEY=tab1)，工作簿 SHA-256 为 `34226070d0b5e78170efa2431ddae7f9d5948779d3e16cba30939104a7dc22f0`。下载链接会随交易所更新，迁移固定了本次使用的公开字段。

原始 2,906 家。宁德时代、比亚迪、迈瑞医疗已有独立种子记录，沿用原 ID，故本次新增候选 2,903 家，涵盖 249 个城市或地区、19 个行业大类。企业主要集中在制造业。这份名录没有覆盖全部雇主，注册地也无法代表所有办公地。

- 公司全称、英文名称、城市和行业取自名录。行业去掉分类字母，城市去掉末尾的“市”。省直辖县级行政区划按名录注册地址细化为澄迈、五家渠、潜江、济源或石河子。
- 证券简称去掉空格并统一全半角。展示名去掉证券标记（如 *ST、A、-U），保留规范化证券简称及六位证券代码供搜索。常用品牌、产品名及缩写由项目补充，仅用于查找关联公司。选择时请核对公司全称。
- 每条新记录使用固定 UUID 前缀 `20000000-0000-4000-8000-000001` 加六位代码，来源为 `import`。未来刷新前核对主体和代码变动，避免将不同主体的评价合并。
- 仅录入企业信息。不会创建账号、邮箱认证域名、认证标记、部门、评价、推荐率或评分。

## 发布与验证

通过正常 Web 发布流程应用 Drizzle 迁移 `0028_expand_company_directory`。无需在生产手动重复运行种子文件。迁移保留已有记录，包括待审核、驳回和软删除的记录，按名称、简称、注册名、已有别名及代码检查冲突。原平台种子中符合 ID、名称和公开状态条件的公司只增补搜索别名。已有数据不同会影响新增数量。

在预发布库核对本批收录情况，并验证搜索“顺丰速运”“BOE”“000002”、按城市筛选和查看无评价的公司。

```sql
SELECT count(*) AS companies, count(DISTINCT city) AS regions,
       count(DISTINCT industry) AS industries
FROM companies
WHERE source = 'import' AND id::text LIKE '20000000-0000-4000-8000-000001%'
  AND review_status = 'reviewable' AND deleted_at IS NULL;
```

发现错误时使用后续迁移按 ID 修正资料，或在审核中暂停相关公司的公开展示。保留公司 ID 及关联的真实用户内容。

## 2026 年 12 月 29 日补充集团员工人数

为 18 家常见公司补录集团合并口径的公开人数。来源为 Stock Analysis 各上市公司的 Employees 页。每项在 `apps/web/src/lib/server/directory/existing.json` 保留 `countSource`、`countAsOf`、`employeeCount` 与 `countQualifier`。例如[腾讯控股](https://stockanalysis.com/quote/hkg/0700/employees/)在 2026 年 9 月 30 日统计为 119,398 人。各公司统计日期不同，所指范围是相应上市集团，不能据此判断具体办公地点或独立子公司的人数。

更新时先核对公司、上市主体和披露日期，再在预演库执行目录导入。公司卡片使用带口径的 `size`，已有研发、总部等局部人数仍按原文展示。没有可靠披露时留空。员工人数不作为打分样本，也不参与排序。
