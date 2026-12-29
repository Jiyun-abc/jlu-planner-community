# 吉课 · 虚拟排课

在正式选课前，先用整学期的课表试排教学班。吉课是面向吉林大学学生的非官方 Windows 桌面工具，手动登录后读取当前可见课程，所有排课操作仅在本机生效。

**[下载 Windows x64 免安装版](https://github.com/Jiyun-abc/jlu-planner-community/releases/latest)** · [使用说明](使用说明.md) · [更新记录](CHANGELOG.md) · [隐私与反馈](SECURITY.md)

## 快速开始

在发行页的 Assets 中下载文件名以 `-win-x64.zip` 结尾的压缩包。解压整个目录后双击 **吉课.exe**。首次使用时课程库为空。

<details>
<summary>如何校验下载的文件</summary>

下载同一版本的 `.sha256` 文件，在下载目录打开 PowerShell。以 v1.1.0 为例，运行以下命令并比对输出的两行哈希值，大小写可忽略。如果两者不同，请勿运行。

```powershell
$file = 'jlu-planner-community-1.1.0-win-x64.zip'
(Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash
(Get-Content -LiteralPath "$file.sha256").Split(' ')[0]
```

</details>

## 试排课程

1. **采集课程**　打开学校窗口，手动登录，进入目标批次并清空筛选条件。回到吉课开始采集，核对各类条数后保存。
2. **按空闲时间选课**　任选第 1 至 19 周，点击具体节次，查看该周匹配的教学班。也可按课程名、教师、课号或分类查找。
3. **检查全学期冲突**　加入一个班会排入全部上课时段。即使当前周空闲，只要其他周的星期和节次重合，就会显示“时间冲突”并禁止加入。缺少时间的班需核实后才能排入。
4. **更新学期**　同一批次先预览变化，再确认替换，保留仍匹配且无冲突的选择。新批次独立保存。

支持推荐课程、通识教育核心课、通识教育基础课、美育类课程和思政选择性必修课。若没有基础课入口，则读取通识教育非核心课，保留官网名称。页面结构变化可能影响采集。详见[使用说明](使用说明.md)。

**使用边界**　只访问本人有权查看的课程。软件不会提交选课或退课，也不会自动导入学校已选课表。资格、名额、通勤时间和考试安排需另行确认。

## 从源码运行

使用 Windows x64、Node.js 26 和 npm，首次安装需要下载依赖和 Electron 运行时。在项目根目录执行以下命令。

```powershell
npm ci
node node_modules/electron/install.js
npm start
```

## 测试与构建

关闭开发窗口后，在干净的工作目录中执行以下命令。

```powershell
npm test
npm run build
npm run e2e
```

- 单元测试覆盖周次解析、冲突、数据更新与存储。桌面测试实际启动 `dist/吉课/吉课.exe`，在独立临时目录中使用虚构课程和模拟学校页面，无需账号。
- 构建脚本只复制指定的程序文件与运行时资源。再次构建前请先移走已有的 `dist/吉课`。分发时保留整个目录及其许可文件。
- `src/collect.cjs` 读取页面，`src/normalize.cjs` 整理教学班，`src/core.js` 处理周次与冲突，`src/store.cjs` 管理本机归档。测试数据在 `tests/fixture.cjs`。

## 隐私和许可

课表、采集链接和历史快照保存在本机。请勿把个人数据、真实页面截图或登录信息提交到仓库。详见[隐私与问题反馈](SECURITY.md)。

项目代码采用 [MIT 许可](LICENSE)。发行包中的 Electron 和 Chromium 组件保留各自许可。
