# AI Prompt评估平台

## 运行方式

### 1. 启动后端服务器（必须先启动）

```bash
cd eval/server
python -m pip install -r requirements.txt
python run.py
```

**重要提示**：
- 需要先创建 `.env` 文件（参考 `env.example`），配置 OpenAI API key
- 后端默认运行在 `http://localhost:8000`
- 看到 "Uvicorn running on http://127.0.0.1:8000" 表示启动成功
- **必须保持后端运行**，前端才能正常工作

### 2. 访问前端界面

在浏览器中打开：`http://localhost:8000`

**故障排查**：
- 如果看到"无法连接到后端服务器"，检查后端是否正在运行
- 如果看到"OPENAI_API_KEY 未设置"，检查 `eval/server/.env` 文件是否存在并包含有效的 API key

## 目录说明
- `web/`：前端静态页面（HTML/CSS/JS）
- `server/`：FastAPI 后端
- `mock/`：虚拟数据与API请求样例
- `TEST_PLAN.md`：功能测试计划

## 数据同步说明
默认从 `eval/mock/sync/metadata.json` 读取录音数据。

**如何从iOS App导入数据？**
请查看 [数据同步指南](DATA_SYNC_GUIDE.md) 了解详细步骤。

如需切换真实导出目录，设置环境变量：
`MOMENT_SYNC_DIR=/path/to/export`

## AI配置

### 环境变量设置

1. 复制环境变量模板文件：
   ```bash
   cd eval/server
   cp env.example .env
   ```

2. 编辑 `.env` 文件，设置你的 OpenAI API key：
   ```bash
   OPENAI_API_KEY=your_openai_api_key_here
   ```

3. 可选配置：
   - `OPENAI_MODEL`: 模型名称（默认：`gpt-5-mini-2025-08-07`）
   - `OPENAI_BASE_URL`: API 基础URL（默认：`https://api.openai.com/v1`）
   - `MOMENT_SYNC_DIR`: 自定义录音数据目录（默认：`eval/mock/sync`）

**获取 API Key**：
- 访问 https://platform.openai.com/api-keys 获取你的 OpenAI API key
