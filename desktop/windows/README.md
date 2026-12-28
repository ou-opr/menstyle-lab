# 型格穿搭实验室 · Windows 桌面版

从 [GitHub Releases](https://github.com/ou-opr/menstyle-lab/releases/latest) 下载带有 `win-x64-setup.exe` 的安装版，或下载 `win-x64-portable.exe` 后直接运行。两个文件使用同一套界面和数据，一般只需选一个。

## 运行和升级

- 面向 Windows 10 / 11 x64，需 .NET Framework 4.7.2 或以上版本和 [Microsoft Edge WebView2 Evergreen 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。缺少运行时时，应用会提示打开微软的下载页。无需安装 Node、Python 或浏览器插件。
- 安装版使用当前用户的 `%LOCALAPPDATA%\Programs\StyleLab`，在桌面和开始菜单创建快捷方式。更新前关闭应用，再运行新安装包。免安装版可放在任意文件夹，升级时关闭应用并替换 EXE。
- 两个版本的衣橱、偏好、日历、收藏和照片均保存在当前 Windows 用户的 `%LOCALAPPDATA%\StyleLab\WebView2`，卸载保留数据。复制 EXE 到另一台电脑时，使用「数据管理」导出和导入 JSON 备份以迁移数据。
- 网页、离线 HTML 和桌面版的存储空间各自独立。从原浏览器打开原来的网址或 HTML，在「数据管理」导出 JSON，然后切回桌面版按 Ctrl + O 选中备份。先检查预演结果，建议使用默认的合并方式。请妥善保管可能包含照片的备份文件。
- 试穿、图册、照片识别可离线使用。联网天气、打开来源、访问好友分享链接需要网络。造型的分享链接使用公开网页版，包含个人单品的搭配可导出图片或复制清单。
- 本版本未使用代码签名证书。可使用 `Get-FileHash -Algorithm SHA256 -LiteralPath <文件路径>` 与同一发布页的 `SHA256SUMS.txt` 比对。

## 操作

点击左上角的「型格」或按 F1 打开桌面菜单。

| 快捷键 | 操作 |
|---|---|
| Ctrl + 1 | 个人方案 |
| Ctrl + 2 | 我的衣橱 |
| Ctrl + 3 | 3D 试衣间 |
| Ctrl + O | 选择 JSON 备份并进入预演 |
| Ctrl + S | 导出 JSON 备份 |
| Esc | 关闭菜单或图册 |

![Windows 桌面版内的试衣间](preview.png)

## 构建和验证

在仓库根目录，使用安装了 Node.js、Windows 自带的 .NET Framework C# 编译器、tar.exe 和 curl.exe 的 Windows x64 机器。

```powershell
npm.cmd ci
npm.cmd run build:windows
npm.cmd run test:windows
```

构建先运行现有单文件构建及离线回归，再编译免安装程序和中文安装包。工具版本和 SHA-256 在 [build.mjs](build.mjs) 固定。首次运行会将 WebView2 SDK 和 NSIS 下载至 `desktop/.cache/`，后续可复用校验相符的缓存。发布文件、离线 HTML 和校验清单位于 `release/`。每次重新编译后的校验值可能不同，请成组发布本次产物。

应用将单文件网页、托管组件、原生加载器和许可文本内嵌至 EXE。WebView2 在进程内响应 `https://stylelab.localhost/`，不启动 HTTP 服务。加载器和许可文本首次运行时写入当前用户的 `%LOCALAPPDATA%\StyleLab\Runtime`。第三方来源只交给系统默认浏览器处理。

`test:windows` 使用单独的临时目录启动真实 WebView2，验证页面、模型、衣物分类、JSON 和 PNG 导出，再把安装包装到测试目录，检查 EXE 校验值、重启、覆盖安装和卸载。测试安装跳过系统快捷方式和注册表写入，保留验证截图与临时配置用于排错。需要支持 WebGL 的桌面环境。
