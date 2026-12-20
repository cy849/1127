# 雾线撤离 / ECHO ZONE

《雾线撤离》是一款受 PUBG 大逃杀玩法启发的原创单人浏览器游戏。你有 3 分 30 秒：搜集补给、击落 5 台巡逻无人机，再赶到绿色信标并停留 2.5 秒。雾线收缩时，安全区外会持续掉血。它与 PUBG 官方无关。

游戏使用原生 HTML、CSS 和 JavaScript，画面由 Canvas 光线投射渲染；无需安装依赖、启动服务器或执行构建。

## 开始游戏

下载或克隆项目，保持文件的相对位置不变，直接用浏览器打开 [index.html](./index.html)。手机和平板也可通过部署后的网页游玩。

## 操作

| 操作 | 桌面端 |
| --- | --- |
| 移动 | `W` / `A` / `S` / `D` |
| 调整视角 | 鼠标或方向键 |
| 射击 | 鼠标左键或 `Space` |
| 换弹 | `R` |
| 使用医疗包 | `F` |
| 冲刺 | `Shift` |
| 暂停 | `Esc` 或 `P` |

触屏端用左下摇杆移动、滑动右半屏调整视角。按住射击键可连发，移动时按住冲刺键可加速。无需外接键盘或鼠标。桌面浏览器若未锁定鼠标，可按住鼠标右键拖动视角，或使用方向键。

## 发布到 GitHub Pages

1. 将游戏目录里的文件提交并推送到 GitHub 仓库的发布分支。确认 `index.html` 位于该分支的**仓库根目录**，不是额外的一层 `echo-zone/` 子目录。
2. 打开仓库的 **Settings → Pages**。在 **Build and deployment** 的 **Source** 中选择 **Deploy from a branch**。
3. 选择刚才推送的分支，目录选 **/ (root)**，然后点 **Save**。
4. 部署完成后，返回 **Settings → Pages**，打开页面提供的网址。若部署未成功，可在仓库的 **Actions** 中查看部署日志。

之后推送到同一发布分支即可更新站点，不需要自定义 GitHub Actions 工作流。详见 [GitHub Pages 发布源官方文档](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)。
