# 在场 Logo

![在场黑白横版标志](preview/Preview.png)

浅色背景用黑标，深色背景用白标。SVG 中的字形已转为路径，无需安装字体。编辑和印刷请优先使用 [SVG 源文件](svg/)，日常排版可以直接使用 [PNG](png/) 或 [JPG](jpg/)。

## 横版、图标与中文字标

| 用途 | 黑标 | 白标 |
| --- | --- | --- |
| 标准横版 · 2800 × 960 | [SVG](svg/Logo-Black.svg) · [透明 PNG](png/Logo-Black.png) | [SVG](svg/Logo-White.svg) · [透明 PNG](png/Logo-White.png) |
| 横版带底色 · 2800 × 960 | [白底 JPG](jpg/Logo-on-White.jpg) · [SVG](svg/Logo-on-White.svg) | [黑底 JPG](jpg/Logo-on-Black.jpg) · [SVG](svg/Logo-on-Black.svg) |
| 小尺寸导航 · 2800 × 960 | [SVG](svg/Nav-Black.svg) · [透明 PNG](png/Nav-Black.png) | [SVG](svg/Nav-White.svg) · [透明 PNG](png/Nav-White.png) |
| 独立图标 · 1080 × 1080 | [SVG](svg/Mark-Black.svg) · [透明 PNG](png/Mark-Black.png) | [SVG](svg/Mark-White.svg) · [透明 PNG](png/Mark-White.png) |
| 中文字标 · 2200 × 1040 | [SVG](svg/Wordmark-Black.svg) · [透明 PNG](png/Wordmark-Black.png) | [SVG](svg/Wordmark-White.svg) · [透明 PNG](png/Wordmark-White.png) |
| 应用图标 · 1024 × 1024 | [SVG](svg/App-Black.svg) · [白底 PNG](png/App-Black.png) | [SVG](svg/App-White.svg) · [黑底 PNG](png/App-White.png) |

导航版放宽了「场」字的笔画间距，适合显示高度约 24–40 像素的场景。可查看[屏幕尺寸对照](preview/Screen.png)和[新旧字标对照](preview/Compare.png)。

## 社交媒体头像

![头像圆形裁切预览](preview/Avatars.png)

头像文件均为 1080 × 1080 的正方形，已为圆形裁切留白。文件名中的 `on-Black` 和 `on-White` 指背景颜色。

| 内容 | 黑底白标 | 白底黑标 |
| --- | --- | --- |
| 独立图标 | [JPG](jpg/Icon-on-Black.jpg) · [SVG](svg/Icon-on-Black.svg) | [JPG](jpg/Icon-on-White.jpg) · [SVG](svg/Icon-on-White.svg) |
| 图标和「在场」 | [JPG](jpg/Name-on-Black.jpg) · [SVG](svg/Name-on-Black.svg) | [JPG](jpg/Name-on-White.jpg) · [SVG](svg/Name-on-White.svg) |

## 预览与历史版本

[预览目录](preview/)包含标准版、黑白组合及应用示意。[纸张效果图](preview/Print-Mockup.png)由 AI 生成，仅供参考。

[历史归档](archive/)按原设计包保留 Z 字标、蓝绿版、橙色及绿色版、调整中文字体前的黑白版。当前黑白版请使用上表中的文件。

Web 使用这里的 `Nav-Black`、`Nav-White`、`Mark-Black` 和 `App-White` SVG。修改后在仓库根目录运行 `node tools/generate-brand-assets.mjs --web-only`，提交生成的导航、分享和安装图标。此命令不修改 iOS 资源。
