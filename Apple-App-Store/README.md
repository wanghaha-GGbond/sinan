# 在场 · Apple App Store 开发版

**iPhone 1.6.0（构建 4）** · Expo 57 · iOS 16.4 起 · `com.sinan.app`

后续 iPhone 开发从本目录开始。它有自己的 npm 工作区、依赖锁和共享模块副本。仓库根目录原有的应用、接口、数据库和发布流程保持独立。

| 用途 | 入口 |
| --- | --- |
| 页面与导航 | [apps/ios/app](apps/ios/app) |
| 组件、逻辑和素材 | [components](apps/ios/components) · [lib](apps/ios/lib) · [assets](apps/ios/assets) |
| 版本与构建配置 | [app.json](apps/ios/app.json) · [eas.json](apps/ios/eas.json) |
| 共享接口和类型 | [packages/shared](packages/shared) |
| 提审材料 | [商店清单](apps/ios/store/README.md) · [简体中文文案](apps/ios/store/zh-Hans.md) · [隐私核查](apps/ios/store/privacy.md) |
| 构建与验收 | [iPhone 发布清单](apps/ios/RELEASE.md) |

## 接续开发

使用 Node.js 22.13 或更新的受支持版本。在仓库根目录进入本文件夹，再安装依赖。

```sh
cd Apple-App-Store
npm ci
npm run typecheck --workspace=@sinan/shared
npm run typecheck --workspace=@sinan/ios
npm run test:release --workspace=@sinan/ios
node --test apps/ios/scripts/expo-dependency-compat.test.mjs
node apps/ios/scripts/sync-company-logos.mjs --check
node apps/ios/scripts/sync-legal.mjs --check
```

按 [环境变量示例](apps/ios/.env.example) 在本机配置 `apps/ios/.env.local`，将 `EXPO_PUBLIC_API_URL` 指向与 Build 4 兼容的测试服务。运行 `npm run dev:ios` 启动 Expo。使用真机时需要手机能访问的地址。需要原生工程时，在装有 Xcode 的 Mac 上进入 `apps/ios`，运行 `npx expo prebuild --platform ios` 生成。

## 版本来源和服务边界

[原始构建 4 源码](https://github.com/wanghaha-GGbond/sinan/tree/apple-app-store-v1.6.0-build-4)对应提交 `63e7f74`。本目录完整保留其中的 iPhone 客户端和共享模块。`apps/web` 仅保留客户端用到的企业图标、索引和法律文案。需要重新转换图标时，按同步脚本说明安装图像工具。

注册、登录、评分、发帖和认证依赖独立服务。后续联调可参考[该版本的服务端](https://github.com/wanghaha-GGbond/sinan/tree/apple-app-store-v1.6.0-build-4/apps/web)，包括职位和半星评分所需的 0034、0035 迁移。保存本目录不会升级现有服务或数据库。

当前为未签名开发源码。准备提交前需核实 Apple 开发者团队、App Store Connect 数字 ID、EAS 项目、备案信息和真实设备验收。证书、私钥、令牌与审核账号请保存在凭据管理系统中。
