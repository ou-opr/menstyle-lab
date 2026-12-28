# 文字内容与第三方资源的许可

> 代码的许可见 [`LICENSE`](LICENSE)（MIT）。本文件管的是**代码之外**的两类内容：站点文字与第三方资源。



## 1) 站点文字内容 — CC BY-NC 4.0

适用范围：`README.md`、`docs/**`、`research/**`（调研笔记）、站内穿搭建议与文案、
`reports/**` 中的评审说明文字。

你可以自由地**复制、分发、改编**，条件是：

- **署名**：注明来源「型格 STYLE LAB」（并附本仓库或站点链接，若可用）；
- **非商业**：不得用于商业目的（含付费咨询服务、带广告的内容农场、商业产品的内置文案）。

许可全文：https://creativecommons.org/licenses/by-nc/4.0/legalcode.zh-Hans

## 2) 第三方资源

| 资源 | 许可 | 说明 |
|---|---|---|
| 真人穿搭照片（`src/assets/looks/`） | [Pexels License](https://www.pexels.com/license/) | [19 张照片及摄影师](reports/ATELIER-2026-12-28.md#照片来源)。各图仅作为搭配示例，模特或摄影师未为本项目背书 |
| 衣物识别训练数据 | [Fashion-MNIST](https://github.com/zalandoresearch/fashion-mnist) · MIT | 数据集版权归 Zalando SE。项目分发本地训练的权重，许可见 [Fashion-MNIST-LICENSE.txt](src/assets/Fashion-MNIST-LICENSE.txt) 和页脚 |
| Microsoft WebView2 SDK | [Microsoft.Web.WebView2](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3537.50) 许可 | Windows 程序内嵌 SDK 的 LICENSE 和 NOTICE 文件，首次启动后可在本机运行组件目录查看 |
| 面料 PBR 贴图（`src/assets/textures/pbr/**`） | **CC0 1.0**（Poly Haven） | 公共领域，无需署名；逐项来源见 `src/assets/textures/pbr/SOURCES.json` |
| Noto Serif SC 子集字体（`src/assets/fonts/*.woff2`） | **SIL OFL 1.1** | 由 Google Noto 原始字体**子集化修改**而来；全文随字体分发于 `src/assets/fonts/OFL.txt` |
| 视频与博主内容（`research/`、资源库外链） | 归各平台创作者 | 本项目**只做链接整理与官方播放器嵌入**，不下载、不转存 |

> OFL 允许修改与再分发（Noto 未声明 Reserved Font Name），条件是保留许可声明；
> 本项目对两个字重做了子集裁剪，因此在该目录保留了完整的 OFL 文本。

## 3) 免责声明

站内建议整理自公开网络内容，穿搭没有标准答案，**不构成专业造型、医疗或消费建议**。
