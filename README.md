# Prompt Experiment Platform

一个用于追踪和优化 Prompt 效果的实验平台。通过记录对话、收集反馈和分析结果，帮助迭代改进 Prompt 设计。

## 功能特性

- 📝 **Prompt 管理**：创建、版本控制和测试不同的 Prompt
- 💬 **对话追踪**：记录 AI 对话历史，追踪 Prompt 效果
- 📊 **反馈收集**：收集用户评分和详细反馈
- 🔄 **A/B 测试**：对比不同 Prompt 版本的效果
- 📈 **数据分析**：查看使用统计和平均评分

## 快速开始

### 前置要求

- Python 3.8+
- OpenAI API Key（获取地址：https://platform.openai.com/api-keys）

### 安装步骤

1. **克隆项目**
   ```bash
   git clone <your-repo-url>
   cd prompt_experiment
   ```

2. **安装依赖**
   ```bash
   cd eval/server
   python -m pip install -r requirements.txt
   ```

3. **配置环境变量**
   ```bash
   cp env.example .env
   # 编辑 .env 文件，填入你的 OPENAI_API_KEY
   ```

4. **启动服务器**
   ```bash
   python run.py
   ```

5. **访问应用**
   
   在浏览器中打开：`http://localhost:8000`

## 项目结构

```
prompt_experiment/
├── eval/
│   ├── server/          # FastAPI 后端
│   │   ├── app.py       # 主应用文件
│   │   ├── run.py       # 启动脚本
│   │   ├── requirements.txt
│   │   └── env.example  # 环境变量模板
│   ├── web/             # 前端静态文件
│   │   ├── index.html
│   │   ├── app.js
│   │   └── styles.css
│   └── mock/            # 示例数据
│       ├── prompts.json
│       ├── sessions.json
│       └── sync/
│           └── metadata.json
└── README.md
```

## 配置说明

### 环境变量

在 `eval/server/.env` 文件中配置：

- `OPENAI_API_KEY`（必需）：你的 OpenAI API key
- `OPENAI_MODEL`（可选）：使用的模型名称，默认 `gpt-5-mini-2025-08-07`
- `OPENAI_BASE_URL`（可选）：API 基础 URL，默认 `https://api.openai.com/v1`
- `MOMENT_SYNC_DIR`（可选）：录音数据目录，默认 `eval/mock/sync`

## 使用指南

详细使用说明请参考 [eval/README.md](eval/README.md)

## 开发

### 运行测试

```bash
cd eval/server
python run.py
```

### 添加新的 Prompt

1. 在 Web 界面中点击"创建 Prompt"
2. 输入版本号和名称
3. 编写 Prompt 文本
4. 保存后可以开始测试

## 许可证

MIT License

## 贡献

欢迎提交 Issue 和 Pull Request！
