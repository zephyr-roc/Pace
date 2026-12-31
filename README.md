<p align="center"><img src="Extension/icons/pace-128.png" width="80" height="80" alt=""></p>
<h1 align="center">Pace · 视频倍速</h1>
<p align="center">在 Safari 里按 0.05× 微调网页视频速度。无后台服务，无遥测。</p>

在视频页面打开工具栏里的 Pace，拖动滑块或点击倍速预设。页面里有多个播放器时，右上角会显示视频编号，点开即可选择。调速只影响选中的视频。

## 在 Mac 上安装

从 [GitHub Releases](https://github.com/zephyr-roc/Pace/releases/latest) 下载 DMG。它包含适用于 Apple 芯片和 Intel 的通用应用，要求 macOS 13 或更新版本。

1. 打开 DMG，把 `Pace.app` 拖入「应用程序」。推出镜像，从「应用程序」打开 Pace 一次。请保留这个应用。
2. 如果之前加载了临时版，先在 Safari 的「设置 → 扩展」中移除旧的临时副本。
3. 如果文件名带有 `-adhoc`，请先在 Safari「设置 → 高级」中显示网页开发者功能，再到「设置 → 开发者」勾选「允许未签名的扩展」。
4. 在 Safari「设置 → 扩展」启用 Pace，允许访问视频网站并刷新页面。

| 附件 | 退出并重开 Safari 后 |
| --- | --- |
| `Pace-*-macOS-universal.dmg` | 已通过 Developer ID 签名和 Apple 公证，按正常方式启用后可持续使用。 |
| `Pace-*-macOS-universal-adhoc.dmg` | 测试版。应用继续留在「应用程序」，要重新允许未签名的扩展，必要时重新勾选 Pace。无需重新选择 ZIP。 |
| `Pace-Safari-*.zip` | 临时扩展，需要重新加载。 |

每次发布只提供与签名状态对应的一种 DMG。ad-hoc 签名供本地测试使用，Safari 仍按未签名扩展处理。macOS 可能阻止首次启动测试版，可选择在本机用 Xcode 签名运行，无需关闭系统安全防护。参见 Apple 的[运行说明](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)和[分发说明](https://developer.apple.com/documentation/safariservices/distributing-your-safari-web-extension)。

## 使用临时 ZIP

1. 下载[最新发布](https://github.com/zephyr-roc/Pace/releases/latest)中以 `Pace-Safari-` 开头的 ZIP，或下载并解压整个项目，找到内含 `manifest.json` 的 [Extension](Extension) 文件夹。
2. 在 Safari 的「设置 → 高级」中勾选「显示网页开发者功能」。
3. 进入「设置 → 开发者」，点「添加临时扩展」（Add Temporary Extension），按系统提示确认。选择上面的扩展 ZIP 或 `Extension` 文件夹。整个项目的源码 ZIP 需要先解压。
4. 在「设置 → 扩展」中启用 Pace，允许它访问要调速的网站。刷新已经打开的视频页面，播放视频后点工具栏的表盘图标。

**临时安装在退出 Safari 或满 24 小时后失效，以先发生的为准。** 如果看不到添加临时扩展的入口，可以用下面的 Xcode 方法。详情见 Apple 的[运行 Safari 网页扩展](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)。

## 调速

| 操作 | 结果 |
| --- | --- |
| 滑块 | 0.25× 到 4×，每格 0.05× |
| 减号或 ⌥ + [ | 减速 0.1× |
| 加号或 ⌥ + ] | 加速 0.1× |
| ⌥ + 反斜线（&#92;） | 在原速和上一次非原速之间切换，初始备用速度为 1.5× |
| 预设 | 0.5×、0.75×、1×、1.25×、1.5×、2×、2.5×、3× |

网页获得焦点后才能使用快捷键。输入框、可编辑区域和输入法组字期间不会触发。在嵌入播放器中，先点一下播放器让它获得焦点。快捷键在当前获得焦点的框架内选择视频，优先考虑画中画、全屏、播放状态和可见面积。手动选定另一个视频时，请在弹窗内调节它。

**记住此站倍速**默认关闭。打开后会将播放器域名和倍速保存在扩展本地存储，之后为该域名新加载的视频恢复速度。嵌入播放器可能与地址栏域名不同，开关下方显示实际生效的域名。关闭开关会删除该域名的记录，当前视频保持原有速度。

**锁定当前倍速**只对当前视频元素有效。网站修改速度时，Pace 会尝试恢复选定倍速。如果网站在 2.5 秒内连续覆盖，最多自动恢复 4 次，然后解除锁定。播放器更换视频元素后，可以用站点记忆延续倍速。

## 用 Xcode 在 Mac 或 iOS 上运行

在 Mac 上安装并启动完整 Xcode 后，在工程根目录运行以下命令。脚本调用 Apple 的打包工具，创建工程并用 Xcode 打开。

```bash
bash Create-Xcode-Project.command
```

默认生成 macOS 工程。追加 `ios` 可仅生成 iOS 工程，追加 `both` 可生成两种目标。也可以通过环境变量 `PACE_BUNDLE_ID` 自定义标识符，默认是 `local.zephyr.PaceVideo`。

1. 在 Xcode 中为应用和扩展目标配置 Signing & Capabilities，选择自己的团队和可用的 Bundle Identifier。
2. 选择对应平台的应用 Scheme，按 ⌘R 运行宿主应用。回到 Safari 的扩展设置中启用 Pace，并授予需要的网站访问权限。
3. 脚本把资源复制到 `build/<平台>` 下的独立工程中。修改源码后可更新工程里的资源，或先移走旧构建目录再重新生成。签名有效期与安装条件取决于开发者账户和所用证书。

iPhone 和 iPad 需安装包含扩展的应用，不能直接导入 Mac 的临时 ZIP。可参考 Apple 的[打包说明](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)及[网站权限说明](https://developer.apple.com/documentation/safariservices/managing-safari-web-extension-permissions)。

## 支持范围与隐私

- 处理已授权 HTTP 和 HTTPS 网页中的标准 HTML5 视频，支持动态插入的视频、开放式 Shadow DOM 及已获授权的 iframe。对嵌入视频，可能需要同时允许访问播放器域名。
- 默认不改动网站自有的倍速。主动调速时会请求浏览器保持音调。直播、受限媒体、系统原生播放器、封闭式 Shadow DOM 和自行控制播放时钟的网页可能无法调速。极端倍速下音频表现取决于浏览器与媒体格式。
- 扩展只申请本地存储和网页访问权限，不读取浏览历史，不记录页面地址或标题，不向外部服务器发送请求。视频探测信息只用于当前弹窗。可在 Safari 中按网站授权。
- 没找到视频时，先播放几秒，再检查播放器网站是否已授权。最近安装或修改权限后，刷新视频所在的网页。

## 测试与打包

自动化测试使用 Node.js 22 或更新版本，模拟网页、媒体事件和扩展消息。打包脚本只需要 Python 3。扩展运行时不需要安装任何依赖。

```bash
node --test tests/extension.test.cjs
python3 tools/package.py
```

生成的扩展 ZIP 位于 `dist/`。图标已随源码提供，修改 SVG 后才需要使用装有 `sharp` 的 Node 环境运行 `node tools/icons.cjs`。

在本机的 Safari 中检查真实播放效果时，从仓库根目录启动仅监听本机的测试页。

```bash
python3 -m http.server 8717 --bind 127.0.0.1 --directory tests/site
```

打开 [本地测试页](http://127.0.0.1:8717/)，给 Pace 授权并刷新。页面中的读数直接来自视频元素。测试结束后在终端按 Control + C。

- [ ] 将 12 秒计时视频设成 2×，观察一次循环是否约 6 秒。点击 1× 恢复。
- [ ] 在弹窗中切换到嵌入播放器，只修改它的速度。
- [ ] 打开站点记忆，模拟换集和动态添加视频，确认速度恢复。关闭记忆后刷新，确认恢复播放器默认值。
- [ ] 打开锁定，点击「网页改回 1×」，确认能恢复。再关闭锁定，确认网页可自行调整倍速。
- [ ] 在输入框内外使用快捷键，确认只在输入框外调速。

## 发布

推送到 `main` 或提交拉取请求时，GitHub Actions 会运行测试并生成临时 ZIP 和 ad-hoc 测试 DMG。这些构建不会接收签名凭据。macOS 任务校验两个架构、内嵌扩展和镜像内容。发布任务会核对 SHA-256，直接上传通过验证的文件。

更新清单版本号和 [发布说明](tools/release-notes.md) 后，任选一种发布方式。检查通过后，工作流会创建 GitHub Release 并附上 DMG、临时安装 ZIP 和校验文件。

- 推送与清单版本相符的版本标签，例如 `v1.0.0`。
- 在 Actions → Safari extension → Run workflow 选择 `main`，勾选发布选项。工作流会为该次构建的提交创建新标签，已有标签不会被覆盖。

### Developer ID 签名和公证

发布时，以下五项全部留空会生成明确标注的测试 DMG。如果只配置了其中一部分、签名失败或 Apple 未接受公证，发布会停止。要生成常规分发版本，在仓库 Settings → Secrets and variables → Actions → Repository secrets 配置以下条目。只允许可信维护者推送发布标签和修改工作流。

| Secret | 取值 |
| --- | --- |
| `PACE_CERTIFICATE_BASE64` | 从 Mac 的钥匙串导出含私钥的 Developer ID Application 证书，用 `base64 -i signing.p12 \| pbcopy` 将文件编码后复制到剪贴板。 |
| `PACE_CERTIFICATE_PASSWORD` | 该 .p12 文件的导出密码。 |
| `PACE_APPLE_ID` | 用于提交公证的 Apple 账户邮箱。 |
| `PACE_APP_PASSWORD` | 该账户创建的 App 专用密码，勿使用账户登录密码。 |
| `PACE_TEAM_ID` | 与签名证书匹配的 10 位团队 ID。 |

私钥与密码只应存入 GitHub Secrets，切勿提交至仓库或粘贴到 Issue。发布步骤使用临时钥匙串，依次签名扩展、宿主和镜像，向 Apple 提交 DMG，公证成功后装订并验证票据。参考 [Apple Developer ID](https://developer.apple.com/support/developer-id/)、[公证说明](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)和 [GitHub 的证书安装指南](https://docs.github.com/en/actions/how-tos/deploy/deploy-to-third-party-platforms/sign-xcode-applications)。

## 许可证

[MIT](LICENSE)
