# 专利语义云图

6,187 件专利的三维交互演示。打开后默认自动旋转，支持悬停查看编号和名称、拖动旋转、滚轮缩放及 IPC 类别筛选。悬停时自动旋转暂停，移开后继续；手动拖动后停止自动旋转，点击“自动旋转”可恢复。

数据直接使用多模态多语种专利标引系统保存的三维投影，不重新计算坐标。网页仅包含展示所需的专利编号、名称、类别及三维坐标，无模型、全文或后端接口。

## 发布

GitHub Pages：选择 `main` 分支、`/(root)`，以静态网页发布。

在线地址：https://abearkeeper.github.io/patent-cloud-demo/

## 演示

浏览器可直接打开 `index.html`。WPS 内嵌展示使用上述在线网址，并须在放映电脑上允许加载该网址。

PowerPoint 内嵌展示使用 `powerpoint-content.html` 和 `patent-cloud-manifest.xml`。这是 Office 内容加载项；首次使用需注册 manifest，再打开包含对应加载项引用的 PPTX。网页只显示点云，不读取或修改演示文稿内容，配置权限为 `Restricted`。

数据快照：`dd6bf17b3fe34ef99aed13117bee1d55`。其中 46 件专利未提供名称，悬停时仍显示其专利编号。
