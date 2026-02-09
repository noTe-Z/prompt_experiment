# 数据同步指南：从iOS App导入录音到实验平台

本指南将帮助你从iOS App导出录音数据，并导入到实验平台进行AI prompt实验。

## 步骤1：从iOS App导出数据

### 1.1 打开录音仓库页面
1. 在iOS App中，点击右下角的"仓库"按钮（或从录音页面进入）
2. 确保你在"我的录音"标签页

### 1.2 导出数据
1. 点击右上角的"导出数据"按钮（📤 图标）
2. 等待导出完成（会显示进度指示器）
3. 导出完成后，会自动弹出分享界面

### 1.3 保存到Mac
在分享界面中，选择以下方式之一：

**方式A：通过AirDrop（推荐）**
- 选择你的Mac设备
- 文件会自动传输到Mac的下载文件夹

**方式B：通过"文件"App**
- 选择"存储到文件"
- 选择"iCloud Drive"或"我的iPhone"
- 在Mac上通过Finder访问iCloud Drive，找到导出的文件夹

**方式C：通过其他应用**
- 可以使用任何支持文件分享的应用（如邮件、微信等）

### 1.4 导出包结构
导出的文件是一个zip压缩包（`moment_export.zip`），解压后包含以下内容：
```
moment_export/
├── recordings/          # 所有录音的音频文件（.m4a格式）
│   ├── recording_20260207_142300.m4a
│   ├── recording_20260207_164500.m4a
│   └── ...
├── metadata.json        # 录音元数据（ID、时间戳、转录文本等）
└── text_notes.json      # 文本笔记数据
```

## 步骤2：将数据导入实验平台

### 2.1 准备同步目录
1. 将导出的zip文件复制到Mac上的某个位置，例如：
   ```bash
   ~/Desktop/moment_export.zip
   ```

2. 解压zip文件：
   ```bash
   cd ~/Desktop
   unzip moment_export.zip -d moment_export
   ```

### 2.2 配置实验平台
有两种方式配置数据源：

**方式A：使用默认位置（推荐）**
1. 将解压后的文件夹重命名为 `sync`
2. 将其移动到 `eval/mock/sync/` 目录（替换现有的mock数据）
   ```bash
   # 备份现有数据（可选）
   mv eval/mock/sync eval/mock/sync.backup
   
   # 复制你的导出数据
   cp -r ~/Desktop/moment_export eval/mock/sync
   ```

**方式B：使用环境变量**
1. 设置环境变量指向你的导出目录（解压后的文件夹）：
   ```bash
   export MOMENT_SYNC_DIR=~/Desktop/moment_export
   ```
2. 或者在 `eval/server/.env` 文件中添加：
   ```
   MOMENT_SYNC_DIR=/Users/yourname/Desktop/moment_export
   ```

### 2.3 验证数据格式
确保 `metadata.json` 文件格式正确：
```json
{
  "recordings": [
    {
      "id": "uuid-string",
      "timestamp": "2月7日 14:23",
      "duration": "02:35",
      "transcript": "原始转录文本...",
      "polishedTranscript": "精校转录文本...",
      "created_at": "2026-02-07T14:23:00"
    }
  ]
}
```

## 步骤3：启动实验平台

### 3.1 启动后端服务器
```bash
cd eval/server
python -m pip install -r requirements.txt
python run.py
```

### 3.2 访问前端
在浏览器中打开：`http://localhost:8000`

### 3.3 刷新数据
1. 在"对话实验"标签页
2. 点击左侧面板顶部的"刷新数据"按钮
3. 你的录音应该会出现在左侧列表中

## 故障排查

### 问题1：导出失败
- **检查**：确保有足够的存储空间
- **检查**：确保录音文件没有被删除
- **解决**：重启App后重试

### 问题2：数据没有显示
- **检查**：确认 `metadata.json` 文件存在且格式正确
- **检查**：确认 `recordings/` 目录存在且包含音频文件
- **检查**：查看后端日志是否有错误信息
- **解决**：尝试点击"刷新数据"按钮

### 问题3：录音文件找不到
- **检查**：确认已正确解压zip文件
- **检查**：确认 `recordings/` 目录中的文件名与 `metadata.json` 中的 `fileName` 字段匹配
- **解决**：重新导出并解压数据

### 问题4：转录文本为空
- **说明**：这是正常的，如果录音还没有完成转录
- **解决**：在iOS App中等待转录完成后再导出

## 数据更新流程

当你有了新的录音数据时：

1. **增量更新**：只导出新的录音（iOS App会导出所有数据）
2. **替换数据**：解压新的zip文件，将新的导出文件夹替换旧的 `sync` 目录
3. **刷新平台**：在实验平台中点击"刷新数据"

## 注意事项

1. **隐私保护**：导出的数据包含你的所有录音和文本笔记，请妥善保管
2. **数据格式**：不要手动修改 `metadata.json` 文件，可能导致数据损坏
3. **文件路径**：确保使用绝对路径或相对于项目根目录的路径
4. **编码问题**：所有文本文件使用UTF-8编码

## 下一步

数据导入成功后，你可以：
1. 在"对话实验"标签页选择录音进行AI对话
2. 在"Prompt管理"标签页创建和测试不同的prompt版本
3. 查看和对比不同prompt的效果

祝你实验顺利！🎉
