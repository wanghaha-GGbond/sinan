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
