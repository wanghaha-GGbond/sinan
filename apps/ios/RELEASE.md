# iOS 灰度发布清单

本开发分支从测试版标签 `v1.6`（`40eb41e`）创建。iPhone 开发版本为 `1.6.0 (1)`，版本来源为 `app.json`，EAS 使用 `appVersionSource: local`。保持 `EXPO_PUBLIC_LAUNCH_SCOPE_ONLY=true`。当前 Expo 57 原生模块最低支持 **iOS 16.4**。提交 App Store Connect 前，需核对已使用的版本号和构建号。

验收公司首页时，对照测试版 V1.6 的深色玻璃榜单和独立圆角卡片。390 点宽、默认字号下，卡片宽 358 点、高 106 点，相邻卡片间隔 12 点。公司名称后显示星级，MBTI 在卡片第二行。榜单只展示排名和评分相关信息。大字号下优先确保文字可读、操作可达。

## 本地验证

在仓库根目录执行 `npm ci`，进入 `apps/ios` 后按 `.env.example` 配置测试环境。开发机安装 Xcode 和 CocoaPods 后，可用 `npx expo run:ios` 在模拟器上运行。网页回归测试使用隔离的模拟接口，首次运行前执行 `npx playwright install chromium`。

```sh
npm run typecheck
EXPO_PUBLIC_API_URL=https://api.example.test EXPO_PUBLIC_LAUNCH_SCOPE_ONLY=true npm run test:expo-web
npm run export:ios
npm run release:check-config:ci
```

`release:check-config` 会拒绝 localhost、未开启首发范围、占位备案号和错误 API 协议。`--ci` 只允许 EAS/ASC ID 缺失并输出警告，方便在 CI 中先检查其余配置。

## TestFlight 前必须补齐的外部配置

1. 在 `app.json` 写入 `expo.extra.eas.projectId`，并在 `eas.json` 的 `submit.production.ios.ascAppId` 写入 App Store Connect 数字 ID。
2. 在 EAS 环境中设置 staging/production API、真实 APP/ICP 备案号和 `support@sinanapp.cn`。
3. 为 `staging.sinanapp.cn`、`sinanapp.cn` 配置 DNS、HTTPS、数据库和鉴权；`/api/health/ready` 必须返回 `200`。
4. 在 staging 按 `apps/web/src/db/migrations/` 事实源执行全部当前迁移，并确认举报队列可处理。
5. 登录 Apple Developer/EAS 后执行：

```sh
npx eas-cli build --platform ios --profile preview
npx eas-cli build --platform ios --profile production
npx eas-cli submit --platform ios --profile production
```

没有真实 EAS 项目、ASC App ID、备案号和生产域名时，不要用占位值提交商店。

## 灰度验收

- 内部 TestFlight 10–20 人运行 5 天，再邀请 50–100 人运行 7–14 天。
- 真机验证推荐、搜索、公司详情、研报、登录、注册、写评价、有用、举报、屏蔽和注销。
- 覆盖 iPhone SE、标准尺寸和 6.9 英寸设备，iOS 16.4 与当前正式版，弱网/断网/升级/登录过期/后台恢复。
- P0/P1 连续 7 天为零后才提交正式审核；隐私泄露举报必须能在 24 小时内进入人工队列。
