# iOS 灰度发布清单

本开发分支从测试版标签 `v1.6`（`40eb41e`）创建。iPhone 开发版本为 `1.6.0 (1)`，版本来源为 `app.json`，EAS 使用 `appVersionSource: local`。保持 `EXPO_PUBLIC_LAUNCH_SCOPE_ONLY=true`。当前 Expo 57 原生模块最低支持 **iOS 16.4**。提交 App Store Connect 前，需核对已使用的版本号和构建号。

验收公司首页时，对照测试版 V1.6 的深色玻璃榜单和独立圆角卡片。390 点宽、默认字号下，卡片宽 358 点、高 106 点，相邻卡片间隔 12 点。公司名称后显示星级，MBTI 在卡片第二行。榜单只展示排名和评分相关信息。大字号下优先确保文字可读、操作可达。

## 本地和 CI 验证

在仓库根目录执行 `npm ci`，再进入 `apps/ios`。按 `.env.example` 设置模拟器环境。配有 Xcode 和 CocoaPods 的 Mac 可以用 `npx expo run:ios`。网页回归首次运行前执行 `npx playwright install chromium`。以下命令在子 shell 内使用隔离的测试地址，退出后不影响本地环境。

```sh
(
  set -e
  export EXPO_PUBLIC_API_URL=https://api.example.test
  export EXPO_PUBLIC_LAUNCH_SCOPE_ONLY=true EXPO_PUBLIC_DEMO_RATINGS=false
  export EXPO_PUBLIC_APP_FILING_NUMBER=CI-PENDING
  node scripts/sync-company-logos.mjs --check
  npm run test:release
  npm run verify
  npm run test:expo-web
)
```

`verify` 检查 TypeScript、CI 配置并导出 iOS JavaScript 包。只有显式的 `release:check-config:ci` 允许隔离测试地址、`CI-PENDING` 和缺失的 EAS/ASC ID。CI 产物不能用于送审。EAS 安装依赖前会校验实际生产环境，simulator 与内部 preview 跳过商店校验。

## TestFlight 外部配置

1. 关联真实 Expo 项目，在 `app.json` 写入 `expo.extra.eas.projectId`。将 Bundle ID 为 `com.sinan.app` 的 App Store Connect 数字 ID 作为字符串写入 `eas.json` 的 `submit.production.ios.ascAppId`。确认 Apple 签名、EAS 提交凭证可用。密钥不能进入源码或 `EXPO_PUBLIC_*`。
2. 在 EAS production 环境、GitHub production 环境变量和本地发布 shell 中配置相同的 `EXPO_PUBLIC_APP_FILING_NUMBER`（含应用后缀的真实 APP 备案号）及 `EXPO_PUBLIC_SUPPORT_EMAIL`（默认 `support@sinanapp.cn`）。GitHub production 的 `EXPO_TOKEN` 单独存为 Secret。本地发布还要导出 `EXPO_PUBLIC_API_URL=https://sinanapp.cn`、`EXPO_PUBLIC_LAUNCH_SCOPE_ONLY=true`、`EXPO_PUBLIC_DEMO_RATINGS=false` 和 `EXPO_NO_DOTENV=1`。检查脚本只读进程环境，正式构建禁用本地 `.env`。
3. 确认 `staging.sinanapp.cn` 和 `sinanapp.cn` 的 DNS、HTTPS、数据库及鉴权隔离，两端 `/api/health/ready` 返回 200。在 staging 按 `apps/web/src/db/migrations/` 执行当前迁移并验证举报队列。核实生产库无演示账号、示例打分或虚构帖子。`EXPO_PUBLIC_DEMO_RATINGS` 只控制示例标签，无法清理后端数据。
4. 对照实际数据流核对隐私政策、App Store Connect 隐私问卷和构建出的 Privacy Manifest。账号联系方式、用户 ID、帖子和证明图片、交互数据、游客举报去重用的随机标识用于应用功能，不用于跨应用追踪。真机确认用户主动选择照片时的用途说明，以及配图公开、证明仅限审核的边界。应用不申请相机、麦克风或 Face ID 权限。
   - 公司库的定位操作仅请求使用期间的大致位置。坐标留在设备上，用户确认城市后才传递城市筛选条件。应核对 App Store Connect 中粗略位置与应用功能的披露。真机覆盖拒绝、仅本次授权、手选、清除筛选和退出页面后定位才返回。
   - 核对新版公司查询接口支持 `sort=featured`，排行榜接口包含 `fullName`。首选名单只参与公司目录的排序，不改变榜单和评分。公司库有新增图标时按 `apps/web/public/company-logos/README.md` 同步图标。
5. 检查 App Store Connect 已有构建号。EAS 在本地版本源上递增，临时 CI 机器的改动不会写回仓库。再次构建同一营销版本前，先在源码中核对并更新构建号基数，避免复用已上传的号码。

## 构建和上传

EAS 命令在 `apps/ios` 中运行，依赖安装使用仓库根目录的锁文件。确认当前提交、配置和目标项目后再执行。

```sh
npm run release:check-config
npx --yes eas-cli@22.5.0 build --platform ios --profile preview
npm run build:testflight
```

本地上传需要明确授权，并且必须在对应 Git 提交上运行 `npm run submit:testflight -- <build-id>`。将参数替换为本次构建的 UUID。脚本检查构建状态、平台、分发方式、项目、配置、版本和提交，拒绝模糊选择。

GitHub Actions 仅从 `main` 手动运行 **Build iOS for TestFlight**。填入已存在且指向 main 历史提交的 `ios-vX.Y.Z` 标签，版本须与标签内 `app.json` 一致。推送标签不会触发构建。默认只构建，明确勾选上传选项后才会提交本次通过校验的构建。需要人员审批时在 GitHub 的 production 环境中配置审批人。上传到 TestFlight 后仍须单独进行 App Store 审核和发布。

## 灰度验收

- 内部 TestFlight 10–20 人运行 5 天，再邀请 50–100 人运行 7–14 天。
- 真机验证推荐、搜索、公司详情、研报、登录、注册、写评价、有用、举报、屏蔽和注销。
- 覆盖 iPhone SE、标准尺寸和 6.9 英寸设备，iOS 16.4 与当前正式版，弱网/断网/升级/登录过期/后台恢复。
- P0/P1 连续 7 天为零后才提交正式审核。隐私泄露举报必须能在 24 小时内进入人工队列。

## 模拟器与服务核对

- GitHub 的 **iOS CI** 支持手动勾选 `run_simulator`。该任务在 macOS 新建临时 iPhone 模拟器，使用预发布地址编译并启动 Release，检查进程仍然存活，然后保存启动截图。它不会创建签名包或提交审核。仍需人工检查截图、键盘、权限和真机行为。
- 改动网站政策后执行 `node scripts/sync-legal.mjs` 更新 App 内置文本。CI 使用 `--check` 核对版本。
- 本地及 GitHub 上传 TestFlight 前均执行 `npm run release:check-service`，以匿名 GET 核查正式域名的健康状态、注册配置、访客身份、公司库、社区、隐私政策、协议和支持邮箱。该检查不会发送邮件或创建账号。若注册返回邀请制，需给 App 审核人员提供有效测试账号及必要的访问说明。真实邮件收发、审核响应和生产数据库内容仍需单独核验。
- 数据库联调需在独立空库运行。配置测试用 `DATABASE_URL`、`DATABASE_ADAPTER=pg` 和测试用 `AUTH_SECRET` 后，在仓库根目录运行 `npm run db:migrate --workspace=@sinan/web` 及 `npm run test:integration --workspace=@sinan/web -- ios-release`。测试的邮件回调只保存在当前进程内，覆盖账号、审核、回复、屏蔽及注销。
