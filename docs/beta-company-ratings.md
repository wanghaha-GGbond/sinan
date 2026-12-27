# 测试版公司目录和打分

手机网页和 Expo 共用「社区 / 公司 / 我的」三个入口。网页公司页位于 `/companies`，独立打分从 `/rate` 或 `/company/{id}/ratings` 进入。Expo 的公司页沿用已有的 `/search` 路径。

## 在独立 PostgreSQL 环境准备数据

先配置项目所需的数据库、登录密钥和邮件设置。在 `apps/web` 运行以下命令。导入脚本从进程环境读取 `DATABASE_URL`，默认只在本地校验目录和图标。

```sh
npm run db:migrate
node scripts/import-company-directory.mjs
node scripts/import-company-directory.mjs --apply
```

迁移 `0030_company_ratings` 创建打分表和统计视图。`--apply` 才会写入公司库。脚本按标识和名称跳过冲突公司，对匹配且未认领的公开记录补充缺失字段和别名。它不会导入用户、示例分数或讨论。

## 统计规则

- 登录后选择在职、前员工或实习生，自报任职身份。提交 1 至 5 星总体分和薪酬、成长、直属领导、加班真实度、承诺兑现五项分。只有总体分参与排名。
- 每个账号对同一家公司保留一份独立打分，修改会更新计分时间。若没有独立打分，取该账号最近一条公开长评价的方向分除以 2。无法区分作者的历史记录不计入榜单。原长评价仍保留十分制。
- 公司详情显示全时期汇总。榜单按上海时间选取本年度或本月的有效样本，满 3 个独立账号后上榜。依次按均分、样本数降序及公司 ID 升序取前 20 家。手机先显示前 5 家，可展开查看剩余名次。
- 公司目录默认按公开评价数和打分人数降序排列。并列时按公司 UUID 排序，避免同一名称前缀的公司集中展示，翻页和刷新保持稳定。
- `GET /api/companies/leaderboard` 读取榜单。`GET` 和 `PUT /api/companies/{id}/ratings` 读取和更新当前账号评分。公开结果仅含汇总信息。注销账号时删除独立打分。
- 如在独立演示库展示虚构数据，网页和 Expo 分别设置 `NEXT_PUBLIC_DEMO_RATINGS=true` 与 `EXPO_PUBLIC_DEMO_RATINGS=true` 以标注示例。两个开关都只控制标签。

## 从公司选择到面试准备

- 在公司库打开“公司对比”，或在公司详情页把当前公司放进第一栏。选中一项时，面试追问随之切换。两家公司都没有填写该项时显示暂无数据，不计算差距。两端都使用 `/compare?left=<公司 ID>&right=<公司 ID>&focus=<分项键>`。
- 搜索使用 `GET /api/companies/search?picker=1&q=...`，最多返回 12 份名称和城市。选中后才请求 `GET /api/companies/{id}?view=compare`。每家公司用一次 SQL 查询读取可公开资料及五项汇总，不取个人问卷。每个分项只统计该题有效答案，长评跳过的问题不算入该项人数。重点和差距依据显示到一位小数的分数。
- “问问”只把枚举中的话题带到对应公司社区。页面会优先恢复已有草稿。用户可以改写问题，只有主动提交才会发帖。
- 迁移 `0033_saved_company_comparisons` 新建账号私有的对比记录。只有主动保存才会写入。每人可留一组公司 ID 和关注的分项，名称和分数在查看时重新读取。关注列表沿用已有社区关注关系。未归属到具体账号的旧本地收藏不自动合并。
- `/api/me/comparison` 的 GET、PUT 和 DELETE 都需要有效登录态和匹配的 `X-Sinan-Form-Owner`。PUT 只接受 `left`、`right`、`focus`。两个 ID 必须属于不同的可见公司。GET 隐藏下架公司，注销账号会移除保存记录。响应禁止共享缓存。

## 2026 年 12 月公司档案补充

新增 28 家在华外企和 2 家上市公司的品牌档案。原始条目的 `website` 保存各机构官网、当地办公地点或投资者关系页面。城市取代表性办公地点或业务所在地，不能据此断言法定注册地址或唯一办公地。中英文简称只是搜索入口，不代表邮箱认证、集团及子公司的任职身份互通。没有可靠资料时，规模和薪酬留空。

原有品牌的简介、英文名及资料链接在 `apps/web/src/lib/server/directory/brands.json` 维护，网页资料面板与导入工具共用。导入时保留已有英文名称和人工编辑的资料。补齐宁德时代的资料时采用[深交所名录](https://www.szse.cn/market/product/stock/list/index.html)中的代码 300750。已有的公司资料也可从[美团](https://www.meituan.com/)、[京东](https://corporate.jd.com/)、[华为](https://www.huawei.com/cn/corporate-information)等企业的公开页面查验。
