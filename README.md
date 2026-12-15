# Aura Tab 1.3.0

Aura Tab 是一个面向 Chrome 的自定义新标签页扩展。它以 Material Design 3 Expressive 风格呈现搜索、快捷链接、壁纸、日历和媒体信息栏，并提供多语言界面与可调整的外观设置。

![Fuck The Chrome Original New Tab](https://cdn.postimage.me/2026/12/13/-2026-12-13-193849.png)

## 功能一览

- 在 Google 与 Bing 之间切换搜索引擎，并可选择启用搜索建议。搜索建议依赖搜索服务的非正式补全接口，服务端变化可能导致功能暂时不可用。
- 添加、编辑、固定和删除快捷链接，可选择在当前标签页或新标签页打开。
- 为快捷方式选择 Material 图标、Lawnicons、自定义图片或网站自动图标。Lawnicons 支持按名称搜索和换色。
- 选择纯色画布、Bing 每日壁纸、随机动漫壁纸或自定义图片，也可上传本地图片；可调节壁纸模糊和暗角效果。
- 设置浅色、深色或跟随系统主题，选择预设或自定义强调色，并可启用从壁纸提取配色的莫奈取色效果。
- 调整 Logo 大小、页面缩放、毛玻璃效果、窗口拖动倾斜与视差效果，以及自定义光标。
- 在右下角信息栏查看时钟、日期、日历和媒体信息。日历支持中国节日与官方假期调休、日本法定节假日、二十四节气和日本年号显示。
- 可选开启背景音乐频谱，并调整显示效果。音频采集需由用户在页面设置中主动启动。
- 提供简体中文、繁体中文、英语和日语界面。
- 设置、快捷链接与节气/假期数据缓存在浏览器本地，刷新或重新打开页面后继续使用。

## 安装与使用

1. 下载或克隆本项目到本地，并解压到一个固定目录。
2. 在 Chrome 地址栏打开 `chrome://extensions`。
3. 开启右上角的“开发者模式”。
4. 选择“加载已解压的扩展程序”，并选中项目目录，也就是包含 `manifest.json` 的目录。
5. 打开新标签页即可使用 Aura Tab。首次加载图标和配置可能需要一点时间。

更新已加载的扩展时，请保留原目录，在 `chrome://extensions` 中点击 Aura Tab 的「重新加载」，再打开一个新标签页。无需卸载扩展。

## 设置与数据

点击页面上的设置入口即可调整功能。设置通过 Chrome 的本地扩展存储保存。若在普通网页环境下运行部分日历模块，则其缓存会回退到该网页的 `localStorage`。

本项目不会将设置上传到项目作者的服务器。搜索、壁纸、日历数据与音频采集会按所选功能访问相应的第三方服务或由 Chrome 请求用户授权。搜索建议可在设置中关闭。

## 1.3.0 更新

### 快捷方式图标

- 在启动器中添加或编辑快捷方式，切换到「Lawnicons」，输入 `github` 等关键词，点选图标后保存。图标库随扩展提供，首次打开时按需加载，滚动列表可查看更多结果。
- Material 和 Lawnicons 分别记住本次编辑中的选择。在图标搜索框按 Enter 不会提交表单，未选中有效的 Lawnicons 图标时会提示选图。
- 上传本地图片时，读取完成后才能保存。连续选图以最后一次为准。切换图标类型、改填图片网址或取消编辑后，先前的读取结果不会覆盖新选择。读取失败时保留原图，可重新选择同一文件。

### 设置与实时预览

- 打开设置后，可再打开启动器或日历，边调节外观和日历选项，边查看效果。点击窗口露出的部分即可将它移到最前，拖动或缩放设置窗口时也会保留预览。
- 若日历或启动器已打开但被遮住，点击右下角日期或 Dock 启动器按钮可将它移到最前。再次点击对应按钮即可收起。切换层级时保留选中日期和搜索内容。
- 按 Esc 依次关闭最前方的弹窗或面板。快捷方式编辑框和右键菜单优先关闭。

## 1.2.0 更新

- 多个标签页可同步设置，保存失败时保留草稿并支持重试。若其他标签页已修改同一条快捷链接，覆盖前会提示确认。
- 日历新增中国节假日与调休、日本法定节假日、二十四节气和日本年号显示。网络不可用时可查看已缓存的数据。
- 搜索建议可在设置中关闭。按 Esc 或点击搜索框外部收起建议后，迟到的结果不会让列表重新弹出。
- 切换壁纸或手动选色后，先前的下载和取色结果不会覆盖新选择。
- 音频采集需在当前标签页手动启动。停止采集后，即使授权稍后通过，频谱也不会重新启动。

## 数据来源与许可

- [Lawnicons](https://github.com/LawnchairLauncher/lawnicons) 由 Lawnchair 团队及社区贡献者维护，采用 [Apache License 2.0](https://raw.githubusercontent.com/LawnchairLauncher/lawnicons/develop/LICENSE)。本项目将图标路径整理为 `assets/lawnicons.json`，供浏览器在本地绘制 SVG。[随附许可文本](licenses/Lawnicons-Apache-2.0.txt)适用于该图标资源。各品牌名称及商标归其权利人所有。
- 二十四节气日期数据来自 [Koyomi Days Open Data](https://koyomidays.com/en/open-data/)，许可为 CC BY 4.0。
- 日本法定节假日 CSV 由[日本内阁府](https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv)公布。
- 中国节假日数据由 [Timor API](https://timor.tech/api/holiday/) 提供。

---

前端设计：Sakuraba_Haruhi，Gemini 4 Hydrogen

后端开发：Gemini 4 Hydrogen，ChatGPT 6.1 Sol，ChatGPT 6.3 Astra

项目发起&初期构建：[Sakuraba_Haruhi](https://github.com/SakurabaHaruhi-AmenomiyaHotaru)

---
## 项目小故事 By Sakuraba_Haruhi

这个充满 love 的 project 源自于悠日的一时兴起\~

因为清水抱怨新版 Chrome 的默认新标签页不是很好看的缘故...于是悠日出于对清水的 love...就试着拷打 Hydrogen 酱整了这么个东西出来(｡ﾉω＼｡)

开发过程...悠日这边意外的很顺利（因为 Hydrogen 酱的速度真的很快的说，以及自己完全没有进行 code review）...倒是把东西交给清水那边之后让 GPT酱 debug了很长时间~~毕竟 Hydrogen 酱做的东西易燃易爆，甚至 ta 的版本里面的日历事件是写死的，有效期只能管一年~~

project 里面的很多元素来自 ChromeOS！它的 UI 真的非常好看！非常推荐大家去尝试\~

![案发现场1](https://cdn.postimage.me/2026/12/13/Screenshot_20261214-0034102.md.jpg)


![案发现场2](https://cdn.postimage.me/2026/12/13/Screenshot_20261214-003351.md.png)


![一拍即合](https://cdn.postimage.me/2026/12/13/Screenshot_20261214-003338.md.png)

## 后续 update

悠日忘记测试触屏设备的兼容性了！在清水把 project 丢给 GPT 酱之后才发现...不知道 GPT酱有没有做这个的 debug..

在12/19 check 之后如果发现触屏设备兼容性问题，会进行一次相关的 update...

另外...悠日似乎忘记了做 about 和 license 页面（小声）...这些也会在12/19补齐\~
