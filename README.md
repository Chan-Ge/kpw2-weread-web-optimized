# 微信读书网页优化版 · KPW2

面向 Kindle Paperwhite 2 的微信读书网页版增强源码。实测组合为 **KPW2 / 固件 5.12.2.2**，需要已越狱、能运行 KUAL 或书库脚本，并使用 Mesquite 浏览器。KPW3 和 Voyage 尚待实机验证。

## 下载安装包

下载 Releases 里的 `kpw2-weread-web-optimized-v1.0.0.zip`，按包内的《安装与恢复》把 `documents`、`extensions` 和 `weread-beauty` 合并到 Kindle 根目录。整包包含启动器、阅读界面、配套组件和 KUAL 菜单，可直接安装。硬件全刷需要设备上已有兼容的 FBInk。

[下载 KPW2 安装包](https://github.com/Chan-Ge/kpw2-weread-web-optimized/releases/latest)

## 功能

- 全屏正文、点按与滑动翻页、章节进度与东八区时钟
- 四列两行书架，支持搜书
- 字体、字号、行距、段距与独立页边距
- 阅读时调光、手动与定期整屏刷新
- 下一章预读与按需回收浏览器内存

## 构建

准备 Node.js 18 或更新版本，以及自行取得的 Kindle 微信读书网页版美化 v9.9.0 原包。将下方路径替换成原包解压目录。

```powershell
node build.mjs "D:/path/to/upstream-package"
```

构建会生成 `dist/documents/微信读书网页版.sh` 和 `dist/weread-beauty/cssInjections.js`。若已有适配设备的原始启动脚本备份，可在命令末尾额外传入该脚本路径。启动器维护了原包的目录结构。

## 安装与恢复

先按原包说明安装并确认可以登录、开书，再备份 Kindle 上上述两个同名文件。把构建输出复制到 Kindle 根目录下的同名位置，安全弹出 USB，从原有 KUAL 或书库入口启动。回退可复制回备份，恢复系统浏览器可用原包的「关闭微信读书美化」。

全屏和字体识别依赖原包的 `wr-window` 和 `wr-fonts`。硬件全刷使用设备上的兼容 FBInk。可选的低延迟日志监听器可以用 Zig 编译，再复制到 Kindle 的 `weread-beauty` 目录。

```powershell
zig cc -target arm-linux-musleabi -mcpu=arm1176jzf_s -static -Os -s src/browser-log-follow.c -o wr-log-follow
```

## 来源

本项目是在 WeReadBeauty 的 Kindle 微信读书网页版美化基础上开发的增强层。构建时在本地组合用户自备的原包，保留其文件头和署名。上游及 FBInk 的许可由各自项目提供。微信读书账号与内容服务由微信读书提供。
