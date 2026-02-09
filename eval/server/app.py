import json
import os
import sqlite3
import uuid
from datetime import datetime
from pathlib import Path
from typing import List, Optional

import httpx
from dotenv import load_dotenv

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

# Load environment variables from .env file
BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

WEB_DIR = BASE_DIR.parent / "web"
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_SYNC_DIR = BASE_DIR.parent / "mock" / "sync"
SYNC_DIR = Path(os.getenv("MOMENT_SYNC_DIR", DEFAULT_SYNC_DIR))

DB_PATH = DATA_DIR / "moment_eval.db"
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-5-mini-2025-08-07")


def now_iso() -> str:
    return datetime.now().isoformat(timespec="seconds")


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS prompts (
                id TEXT PRIMARY KEY,
                version TEXT NOT NULL,
                name TEXT NOT NULL,
                text TEXT NOT NULL,
                created_at TEXT NOT NULL,
                is_current INTEGER NOT NULL,
                parent_prompt_id TEXT,
                archived INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        # Add archived column if it doesn't exist (for existing databases)
        try:
            conn.execute("ALTER TABLE prompts ADD COLUMN archived INTEGER NOT NULL DEFAULT 0")
        except sqlite3.OperationalError:
            pass  # Column already exists
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                prompt_id TEXT NOT NULL,
                prompt_version TEXT NOT NULL,
                recording_ids TEXT NOT NULL,
                conversation_log TEXT NOT NULL,
                title TEXT,
                created_at TEXT NOT NULL,
                overall_rating INTEGER,
                action_planned INTEGER,
                action_description TEXT,
                is_test INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        # Add title column if it doesn't exist (for existing databases)
        try:
            conn.execute("ALTER TABLE sessions ADD COLUMN title TEXT")
        except sqlite3.OperationalError:
            pass  # Column already exists
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS question_feedback (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                question_text TEXT NOT NULL,
                question_order INTEGER NOT NULL,
                usefulness_score INTEGER,
                feedback_tags TEXT,
                feedback_text TEXT
            )
            """
        )


def seed_prompts() -> None:
    seed_path = BASE_DIR.parent / "mock" / "prompts.json"
    if not seed_path.exists():
        return
    with get_db() as conn:
        existing = conn.execute("SELECT COUNT(*) as count FROM prompts").fetchone()["count"]
        if existing:
            return
        data = json.loads(seed_path.read_text(encoding="utf-8"))
        for prompt in data:
            conn.execute(
                """
                INSERT INTO prompts (id, version, name, text, created_at, is_current, parent_prompt_id)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    prompt["id"],
                    prompt["version"],
                    prompt["name"],
                    prompt["text"],
                    prompt["createdAt"],
                    1 if prompt.get("isCurrent") else 0,
                    prompt.get("parentPromptId"),
                ),
            )


def load_recordings_from_sync() -> List[dict]:
    metadata_path = SYNC_DIR / "metadata.json"
    if not metadata_path.exists():
        return []
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    return metadata.get("recordings", [])


def get_prompt(conn: sqlite3.Connection, prompt_id: str) -> sqlite3.Row:
    prompt = conn.execute("SELECT * FROM prompts WHERE id = ?", (prompt_id,)).fetchone()
    if not prompt:
        raise HTTPException(status_code=404, detail="Prompt not found")
    return prompt


def prompt_stats(conn: sqlite3.Connection, prompt_id: str) -> dict:
    try:
        usage_row = conn.execute(
            "SELECT COUNT(*) as count FROM sessions WHERE prompt_id = ?",
            (prompt_id,),
        ).fetchone()
        usage = usage_row["count"] if usage_row else 0
        
        rows = conn.execute(
            "SELECT overall_rating FROM sessions WHERE prompt_id = ? AND overall_rating IS NOT NULL",
            (prompt_id,),
        ).fetchall()
        if not rows:
            return {"usageCount": usage, "avgRating": 0.0}
        ratings = [row["overall_rating"] for row in rows if row["overall_rating"] is not None]
        if not ratings:
            return {"usageCount": usage, "avgRating": 0.0}
        return {"usageCount": usage, "avgRating": round(sum(ratings) / len(ratings), 2)}
    except Exception as e:
        import logging
        logger = logging.getLogger(__name__)
        logger.error(f"Error in prompt_stats for prompt_id {prompt_id}: {e}")
        return {"usageCount": 0, "avgRating": 0.0}


def aggregate_tags(conn: sqlite3.Connection, session_id: str) -> List[str]:
    rows = conn.execute(
        "SELECT feedback_tags FROM question_feedback WHERE session_id = ?",
        (session_id,),
    ).fetchall()
    tags = []
    for row in rows:
        if not row["feedback_tags"]:
            continue
        tags.extend(json.loads(row["feedback_tags"]))
    return tags[:3]


def session_has_feedback(conn: sqlite3.Connection, session_id: str, overall_rating: Optional[int]) -> bool:
    if overall_rating is not None:
        return True
    row = conn.execute(
        "SELECT 1 FROM question_feedback WHERE session_id = ? LIMIT 1",
        (session_id,),
    ).fetchone()
    return bool(row)


def build_recording_context(recordings: List[dict]) -> str:
    lines = []
    for rec in recordings:
        text = rec.get("polishedTranscript") or rec.get("transcript") or ""
        lines.append(f"- {rec.get('timestamp', '')}：{text}")
    return "\n".join(lines)


def call_openai(messages: List[dict]) -> str:
    if not OPENAI_API_KEY:
        raise HTTPException(status_code=503, detail="OPENAI_API_KEY not set")
    payload = {"model": OPENAI_MODEL, "messages": messages, "temperature": 0.7}
    headers = {"Authorization": f"Bearer {OPENAI_API_KEY}"}
    api_url = f"{OPENAI_BASE_URL}/chat/completions"
    with httpx.Client(timeout=30) as client:
        response = client.post(api_url, json=payload, headers=headers)
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail=f"OpenAI API error: {response.text}")
    data = response.json()
    return data["choices"][0]["message"]["content"]


def generate_initial_questions(recordings: List[dict], prompt_text: str) -> dict:
    refs = [rec.get("timestamp") for rec in recordings if rec.get("timestamp")]
    context = build_recording_context(recordings)
    messages = [
        {"role": "system", "content": prompt_text},
        {
            "role": "user",
            "content": (
                "以下是用户录音的转录内容。请严格按格式输出：\n"
                "标题：<基于总结与问题语义生成的完整标题，简洁但完整>\n"
                "关键问题总结：<2-3句>\n"
                "问题1：<高质量问题>\n"
                "问题2：<高质量问题>\n"
                "问题3：<高质量问题>\n"
                "注意：标题必须基于总结与问题的语义生成，不能截取原文片段。标题应该是一个完整的短语，能够概括对话的核心内容。\n"
                f"{context}"
            ),
        },
    ]
    content = call_openai(messages)
    return {"role": "ai", "text": content, "recordingRefs": refs}


def extract_title_from_ai(ai_text: str) -> str:
    text = (ai_text or "").strip()
    if not text:
        return ""
    lines = text.splitlines()
    for i, line in enumerate(lines):
        line = line.strip()
        if not line:
            continue
        # 匹配 "标题：" 或 "标题:" 开头的行
        if line.startswith("标题：") or line.startswith("标题:"):
            # 提取冒号后的内容
            if "：" in line:
                title = line.split("：", 1)[1].strip()
            elif ":" in line:
                title = line.split(":", 1)[1].strip()
            else:
                continue
            # 如果标题在同一行，直接返回
            if title:
                return title
            # 如果标题在下一行，尝试获取下一行的内容
            if i + 1 < len(lines):
                next_line = lines[i + 1].strip()
                if next_line and not next_line.startswith("关键问题") and not next_line.startswith("问题"):
                    return next_line
    return ""


def extract_summary_from_ai(ai_text: str) -> str:
    """从AI回复中提取'关键问题总结'部分"""
    text = (ai_text or "").strip()
    if not text:
        return ""
    lines = text.splitlines()
    summary_started = False
    summary_lines = []
    
    for i, line in enumerate(lines):
        line = line.strip()
        if not line:
            continue
        
        # 检测"关键问题总结"开始标记
        if line.startswith("关键问题总结：") or line.startswith("关键问题总结:") or line.startswith("### 关键问题总结"):
            summary_started = True
            # 提取冒号后的内容（如果有）
            if "：" in line:
                content = line.split("：", 1)[1].strip()
                if content:
                    summary_lines.append(content)
            elif ":" in line:
                content = line.split(":", 1)[1].strip()
                if content:
                    summary_lines.append(content)
            continue
        
        # 如果已经开始收集总结，继续收集直到遇到下一个部分
        if summary_started:
            # 如果遇到下一个部分（问题1、问题2等），停止收集
            if line.startswith("问题1") or line.startswith("问题2") or line.startswith("问题3"):
                break
            # 如果遇到标题行，跳过
            if line.startswith("标题：") or line.startswith("标题:"):
                continue
            summary_lines.append(line)
    
    summary = "\n".join(summary_lines).strip()
    return summary


def generate_title_from_summary(summary: str) -> str:
    """基于总结通过AI生成标题"""
    if not summary or not summary.strip():
        return ""
    
    messages = [
        {
            "role": "system",
            "content": "你是一个专业的标题生成助手。基于用户提供的问题总结，生成一个简洁但完整的标题，能够准确概括对话的核心内容。标题应该是一个完整的短语，不能是截取的原文片段。"
        },
        {
            "role": "user",
            "content": f"请为以下问题总结生成一个标题：\n\n{summary}\n\n请只返回标题，不要包含其他内容。"
        }
    ]
    
    try:
        title = call_openai(messages).strip()
        # 清理可能的格式标记
        title = title.replace("标题：", "").replace("标题:", "").strip()
        return title
    except Exception:
        return ""


def generate_session_title(ai_text: str) -> str:
    # 总是基于总结生成标题，而不是使用AI第一次生成的标题（可能是截取的）
    summary = extract_summary_from_ai(ai_text)
    if summary:
        generated_title = generate_title_from_summary(summary)
        if generated_title:
            return generated_title.strip()
    
    # Fallback: 如果没有总结，尝试提取AI生成的标题
    title = extract_title_from_ai(ai_text)
    if title:
        return title.strip()
    
    # 最后的fallback: 如果都没有，使用原来的逻辑
    text = (ai_text or "").strip()
    if not text:
        return "对话记录"
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    lines = [
        line
        for line in lines
        if not line.startswith("#")
        and line not in ("关键问题总结", "### 关键问题总结")
    ]
    candidate = lines[0] if lines else text
    candidate = candidate.lstrip("#").strip()
    first_sentence = (
        candidate.split("。")[0]
        .split("！")[0]
        .split("？")[0]
        .split("\n")[0]
    )
    if first_sentence:
        return first_sentence
    return "对话记录"


def generate_followup(prompt_text: str, conversation: List[dict]) -> dict:
    messages = [{"role": "system", "content": prompt_text}]
    for msg in conversation:
        role = "assistant" if msg["role"] == "ai" else "user"
        messages.append({"role": role, "content": msg["text"]})
    messages.append(
        {
            "role": "user",
            "content": "基于以上对话，请提出1-2个深入的follow-up问题，不要重复之前的问题。",
        }
    )
    content = call_openai(messages)
    return {"role": "ai", "text": content}


def next_version(version: str) -> str:
    try:
        if version.startswith("v"):
            base = float(version[1:])
            new = base + 0.1
            return f"v{new:.1f}"
    except Exception:
        return f"{version}.1"
    return f"{version}.1"


class StartConversationRequest(BaseModel):
    prompt_id: str
    recording_ids: List[str]


class SendMessageRequest(BaseModel):
    text: str


class FeedbackItem(BaseModel):
    question_order: int
    question_text: str
    usefulness_score: Optional[int] = None
    feedback_tags: List[str] = Field(default_factory=list)
    feedback_text: Optional[str] = None


class FeedbackRequest(BaseModel):
    overall_rating: Optional[int] = None
    action_planned: Optional[bool] = None
    action_description: Optional[str] = None
    question_feedback: List[FeedbackItem] = Field(default_factory=list)


class PromptCreateRequest(BaseModel):
    version: str
    name: str
    text: str


class PromptUpdateRequest(BaseModel):
    name: Optional[str] = None
    text: Optional[str] = None


class PromptCloneRequest(BaseModel):
    version: Optional[str] = None
    name: Optional[str] = None


app = FastAPI(title="Moment Prompt Lab")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")


@app.on_event("startup")
def on_startup() -> None:
    init_db()
    seed_prompts()


@app.get("/")
def root() -> FileResponse:
    return FileResponse(WEB_DIR / "index.html")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "timestamp": now_iso()}


@app.get("/api/recordings")
def list_recordings() -> List[dict]:
    return load_recordings_from_sync()


@app.post("/api/recordings/refresh")
def refresh_recordings() -> dict:
    recordings = load_recordings_from_sync()
    return {"count": len(recordings), "recordings": recordings}


@app.get("/api/prompts")
def list_prompts() -> List[dict]:
    import logging
    logger = logging.getLogger(__name__)
    
    try:
        with get_db() as conn:
            try:
                rows = conn.execute("SELECT * FROM prompts ORDER BY created_at DESC").fetchall()
                logger.info(f"Found {len(rows)} prompts in database")
            except sqlite3.OperationalError as e:
                logger.warning(f"Database operational error: {e}, reinitializing...")
                # If the DB wasn't initialized or schema is missing, initialize and retry once.
                init_db()
                seed_prompts()
                rows = conn.execute("SELECT * FROM prompts ORDER BY created_at DESC").fetchall()
                logger.info(f"After reinit, found {len(rows)} prompts")
            
            prompts = []
            for row in rows:
                try:
                    stats = prompt_stats(conn, row["id"])
                    # Handle archived field - sqlite3.Row doesn't have .get() method
                    try:
                        archived = bool(row["archived"])
                    except (KeyError, IndexError):
                        archived = False
                    prompts.append(
                        {
                            "id": row["id"],
                            "version": row["version"],
                            "name": row["name"],
                            "text": row["text"],
                            "createdAt": row["created_at"],
                            "isCurrent": bool(row["is_current"]),
                            "archived": archived,
                            "usageCount": stats["usageCount"],
                            "avgRating": stats["avgRating"],
                        }
                    )
                except Exception as e:
                    # If stats calculation fails, still return the prompt with default stats
                    import traceback
                    prompt_id = row["id"] if "id" in row.keys() else "unknown"
                    logger.error(f"Error calculating stats for prompt {prompt_id}: {e}")
                    traceback.print_exc()
                    # Handle archived field - sqlite3.Row doesn't have .get() method
                    try:
                        archived = bool(row["archived"])
                    except (KeyError, IndexError):
                        archived = False
                    prompts.append(
                        {
                            "id": row["id"],
                            "version": row["version"],
                            "name": row["name"],
                            "text": row["text"],
                            "createdAt": row["created_at"],
                            "isCurrent": bool(row["is_current"]),
                            "archived": archived,
                            "usageCount": 0,
                            "avgRating": 0.0,
                        }
                    )
            return prompts
    except Exception as e:
        import traceback
        logger.error(f"Error in list_prompts: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed to load prompts: {str(e)}")


@app.post("/api/prompts")
def create_prompt(payload: PromptCreateRequest) -> dict:
    prompt_id = str(uuid.uuid4())
    created_at = now_iso()
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO prompts (id, version, name, text, created_at, is_current, parent_prompt_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (prompt_id, payload.version, payload.name, payload.text, created_at, 0, None),
        )
    return {"id": prompt_id}


@app.put("/api/prompts/{prompt_id}")
def update_prompt(prompt_id: str, payload: PromptUpdateRequest) -> dict:
    with get_db() as conn:
        prompt = get_prompt(conn, prompt_id)
        name = payload.name or prompt["name"]
        text = payload.text or prompt["text"]
        conn.execute("UPDATE prompts SET name = ?, text = ? WHERE id = ?", (name, text, prompt_id))
    return {"status": "updated"}


@app.post("/api/prompts/{prompt_id}/clone")
def clone_prompt(prompt_id: str, payload: PromptCloneRequest) -> dict:
    with get_db() as conn:
        prompt = get_prompt(conn, prompt_id)
        new_id = str(uuid.uuid4())
        version = payload.version or next_version(prompt["version"])
        name = payload.name or prompt["name"]
        conn.execute(
            """
            INSERT INTO prompts (id, version, name, text, created_at, is_current, parent_prompt_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (new_id, version, name, prompt["text"], now_iso(), 0, prompt_id),
        )
    return {"id": new_id}


@app.post("/api/prompts/{prompt_id}/set-current")
def set_current_prompt(prompt_id: str) -> dict:
    with get_db() as conn:
        get_prompt(conn, prompt_id)
        conn.execute("UPDATE prompts SET is_current = 0")
        conn.execute("UPDATE prompts SET is_current = 1 WHERE id = ?", (prompt_id,))
    return {"status": "ok"}


@app.delete("/api/prompts/{prompt_id}")
def delete_prompt(prompt_id: str) -> dict:
    with get_db() as conn:
        prompt = get_prompt(conn, prompt_id)
        # Only allow deletion of archived prompts
        if not prompt.get("archived", 0):
            raise HTTPException(status_code=400, detail="Can only delete archived prompts")
        conn.execute("DELETE FROM prompts WHERE id = ?", (prompt_id,))
    return {"status": "deleted"}


@app.post("/api/prompts/{prompt_id}/archive")
def archive_prompt(prompt_id: str) -> dict:
    with get_db() as conn:
        prompt = get_prompt(conn, prompt_id)
        # Unset as current if it's the current prompt
        if prompt["is_current"]:
            conn.execute("UPDATE prompts SET is_current = 0 WHERE id = ?", (prompt_id,))
        conn.execute("UPDATE prompts SET archived = 1 WHERE id = ?", (prompt_id,))
    return {"status": "archived"}


@app.post("/api/prompts/{prompt_id}/unarchive")
def unarchive_prompt(prompt_id: str) -> dict:
    with get_db() as conn:
        get_prompt(conn, prompt_id)
        conn.execute("UPDATE prompts SET archived = 0 WHERE id = ?", (prompt_id,))
    return {"status": "unarchived"}


def get_current_prompt(conn: sqlite3.Connection) -> sqlite3.Row:
    prompt = conn.execute("SELECT * FROM prompts WHERE is_current = 1 LIMIT 1").fetchone()
    if not prompt:
        raise HTTPException(status_code=404, detail="Current prompt not found")
    return prompt


@app.get("/api/sessions")
def list_sessions(prompt_id: Optional[str] = None) -> List[dict]:
    with get_db() as conn:
        if prompt_id:
            rows = conn.execute(
                "SELECT * FROM sessions WHERE prompt_id = ? ORDER BY created_at DESC",
                (prompt_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM sessions ORDER BY created_at DESC").fetchall()
        sessions = []
        for row in rows:
            conversation = json.loads(row["conversation_log"])
            has_feedback = session_has_feedback(conn, row["id"], row["overall_rating"])
            sessions.append(
                {
                    "id": row["id"],
                    "timestamp": row["created_at"],
                    "recordingCount": len(json.loads(row["recording_ids"])),
                    "recordingIds": json.loads(row["recording_ids"]),
                    "rating": row["overall_rating"] or 0,
                    "hasFeedback": has_feedback,
                    "tags": aggregate_tags(conn, row["id"]),
                    "promptId": row["prompt_id"],
                    "promptVersion": row["prompt_version"],
                    "isTest": bool(row["is_test"]),
                    "title": row["title"],
                    "conversation": conversation,
                }
            )
        return sessions


@app.post("/api/conversations/start")
def start_conversation(payload: StartConversationRequest) -> dict:
    import logging
    logger = logging.getLogger(__name__)
    
    recordings = load_recordings_from_sync()
    # Debug: log available recording IDs and requested IDs
    available_ids = [rec["id"] for rec in recordings]
    logger.info(f"Available recording IDs: {available_ids}")
    logger.info(f"Requested recording IDs: {payload.recording_ids}")
    logger.info(f"Requested prompt_id: {payload.prompt_id}")
    
    if not payload.recording_ids:
        raise HTTPException(status_code=400, detail="No recordings selected (recording_ids is empty)")
    
    if not isinstance(payload.recording_ids, list):
        raise HTTPException(status_code=400, detail=f"recording_ids must be a list, got {type(payload.recording_ids)}")
    
    selected = [rec for rec in recordings if rec["id"] in payload.recording_ids]
    if not selected:
        raise HTTPException(
            status_code=400, 
            detail=f"No recordings selected. Available IDs: {available_ids[:10]}, Requested IDs: {payload.recording_ids}"
        )
    with get_db() as conn:
        prompt = get_prompt(conn, payload.prompt_id)
        ai_message = generate_initial_questions(selected, prompt["text"])
        title = generate_session_title(ai_message.get("text", ""))
        session_id = str(uuid.uuid4())
        conn.execute(
            """
            INSERT INTO sessions (id, prompt_id, prompt_version, recording_ids, conversation_log, title, created_at, is_test)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                session_id,
                prompt["id"],
                prompt["version"],
                json.dumps(payload.recording_ids),
                json.dumps([ai_message]),
                title,
                now_iso(),
                0,
            ),
        )
    return {"session_id": session_id, "message": ai_message, "title": title}


@app.post("/api/conversations/{session_id}/message")
def send_message(session_id: str, payload: SendMessageRequest) -> dict:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Session not found")
        conversation = json.loads(row["conversation_log"])
        conversation.append({"role": "user", "text": payload.text})
        prompt = get_prompt(conn, row["prompt_id"])
        followup = generate_followup(prompt["text"], conversation)
        conversation.append(followup)
        conn.execute(
            "UPDATE sessions SET conversation_log = ? WHERE id = ?",
            (json.dumps(conversation), session_id),
        )
    return {"message": followup}


@app.post("/api/sessions/{session_id}/retest")
def retest_session(session_id: str, prompt_id: Optional[str] = None) -> dict:
    recordings = load_recordings_from_sync()
    with get_db() as conn:
        row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Session not found")
        current_prompt = get_prompt(conn, prompt_id) if prompt_id else get_current_prompt(conn)
        recording_ids = json.loads(row["recording_ids"])
        selected = [rec for rec in recordings if rec["id"] in recording_ids]
        if not selected:
            raise HTTPException(status_code=400, detail="No recordings found")
        ai_message = generate_initial_questions(selected, current_prompt["text"])
        title = generate_session_title(ai_message.get("text", ""))
        new_session_id = str(uuid.uuid4())
        conn.execute(
            """
            INSERT INTO sessions (id, prompt_id, prompt_version, recording_ids, conversation_log, title, created_at, is_test)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                new_session_id,
                current_prompt["id"],
                current_prompt["version"],
                json.dumps(recording_ids),
                json.dumps([ai_message]),
                title,
                now_iso(),
                1,
            ),
        )
    return {"session_id": new_session_id, "message": ai_message, "title": title}


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str) -> dict:
    with get_db() as conn:
        row = conn.execute("SELECT id FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Session not found")
        conn.execute("DELETE FROM question_feedback WHERE session_id = ?", (session_id,))
        conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
    return {"status": "deleted"}


@app.post("/api/sessions/{session_id}/feedback")
def submit_feedback(session_id: str, payload: FeedbackRequest) -> dict:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Session not found")
        conn.execute(
            """
            UPDATE sessions
            SET overall_rating = ?, action_planned = ?, action_description = ?
            WHERE id = ?
            """,
            (
                payload.overall_rating,
                1 if payload.action_planned else 0 if payload.action_planned is not None else None,
                payload.action_description,
                session_id,
            ),
        )
        for item in payload.question_feedback:
            conn.execute(
                """
                INSERT INTO question_feedback (id, session_id, question_text, question_order, usefulness_score, feedback_tags, feedback_text)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    session_id,
                    item.question_text,
                    item.question_order,
                    item.usefulness_score,
                    json.dumps(item.feedback_tags),
                    item.feedback_text,
                ),
            )
    return {"status": "saved"}
