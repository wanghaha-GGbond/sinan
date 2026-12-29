# 在场 iOS TestFlight 发布手册

## 构建配置

- Bundle ID 为 `com.sinan.app`。V1.6 的开发版本为 `1.6.0 (4)`，版本源为 `apps/ios/app.json`。EAS 在本地版本源上递增生产构建号，临时 CI 环境的修改不会回写仓库。再次构建前先核对 App Store Connect 已使用的号码。
- 生产会话使用 Web API JWT，存放在 iOS Keychain。Web 预览使用 AsyncStorage。
- preview 使用 `https://staging.sinanapp.cn`，production 使用 `https://sinanapp.cn`。两者都启用 `EXPO_PUBLIC_LAUNCH_SCOPE_ONLY=true`，旧演示页面的入口会返回首页。
- Expo app config 声明了 Privacy Manifest 中的访问原因和采集类型，EAS CNG 构建时生成原生清单。

## 构建 4 服务升级

先在恢复演练库运行 `0035_half_star_ratings`。变更列类型会锁定评分表，按数据规模安排维护窗口并核对样本数与总分。服务更新后运行 `npm run release:check-service`，确认健康检查声明 `features.halfStarRatings`。上线后不要直接改回整数列，以免丢失半星。构建 3 只接受整星，读取半星时可能拒绝本人记录或低于 1 的分项均值。内测时让旧构建继续使用隔离库，启用半星前升级所有测试端。回退界面时保留构建 4 的评分读取与校验逻辑。

## 首次关联

1. 准备付费 Apple Developer 与 Expo 账号。在 App Store Connect 创建对应 Bundle ID 的应用，记录 ASC App ID。
2. 在 `apps/ios` 执行 `npx --yes eas-cli@22.5.0 init`，确认 `app.json` 中的 `expo.extra.eas.projectId` 对应真实项目。将 ASC App ID 以数字字符串写入 `eas.json` 的 `submit.production.ios.ascAppId`。不要提交 Apple 密钥。
3. 按 [iOS 灰度发布清单](../apps/ios/RELEASE.md) 配置本地发布 shell、EAS production 和 GitHub production 环境，包括真实 APP 备案号与支持邮箱。确认生产数据库与演示环境隔离，完成 Web API 验收。

## 验收与提交

1. 在仓库根目录执行 `npm ci` 后进入 `apps/ios`。先用 `npm run release:doctor` 查看缺项。运行 `npm run test:release`、`npm run verify` 和 `npm run release:check-config`。CI 模式允许隔离测试地址及缺失的外部 ID，正式构建使用严格检查。
2. 使用 `npm run build:simulator` 验证注册、登录、搜索和公司详情。在真机验证 Keychain 会话跨重启保留，注销后失效。
3. 核对 App Store Connect 隐私问卷，对照[隐私核查表](../apps/ios/store/privacy.md)核实联系方式、标识、内容、图片、交互、粗略位置和选填的薪资区间，确认未用于跨应用追踪。按[商店资料](ios-store-listing.md)准备截图、Beta 描述、反馈邮箱和审核测试账号。
4. 选择一种方式构建。GitHub Actions 从 `main` 手动运行 **Build iOS for TestFlight**，指定已存在且属于 main 历史的 `ios-vX.Y.Z` 标签，默认只构建，明确选择上传后才提交本次构建。本地执行 `npm run build:testflight`，在 Mac 上以 `npm run release:verify-ipa -- /path/to/app.ipa 4` 验签（用实际构建号替换 4），确认上传授权后在同一提交上执行 `npm run submit:testflight -- <build-id>`，参数使用该构建的 UUID。
5. 检查 Apple 的处理结果和 Privacy Manifest 邮件，再开放外部测试。

EAS Submit 上传到 TestFlight。App Store 正式审核与发布仍须单独操作。Apple/Expo 账号、签名证书、ASC App ID 与商店素材由账号持有人配置或授权。
