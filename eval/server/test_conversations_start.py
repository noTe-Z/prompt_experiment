#!/usr/bin/env python3
"""Test suite for /api/conversations/start endpoint"""

import json
import os
import tempfile
import shutil
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest
from fastapi.testclient import TestClient

# Add parent directory to path
import sys
sys.path.insert(0, str(Path(__file__).parent))

from app import app, init_db, seed_prompts, get_db


@pytest.fixture
def temp_db():
    """Create a temporary database for testing"""
    temp_dir = tempfile.mkdtemp()
    db_path = Path(temp_dir) / "test.db"
    
    # Patch the DB_PATH in app module before importing
    import app as app_module
    original_db_path_attr = app_module.DB_PATH
    app_module.DB_PATH = db_path
    
    # Initialize database
    init_db()
    
    yield db_path
    
    # Cleanup
    app_module.DB_PATH = original_db_path_attr
    shutil.rmtree(temp_dir)


@pytest.fixture
def temp_sync_dir():
    """Create a temporary sync directory with test recordings"""
    temp_dir = tempfile.mkdtemp()
    sync_dir = Path(temp_dir) / "sync"
    sync_dir.mkdir()
    
    # Create metadata.json with test recordings
    test_recordings = [
        {
            "id": "test-recording-1",
            "created_at": "2026-02-03T00:47:19Z",
            "duration": "02:35",
            "timestamp": "2月3日 08:47",
            "transcript": "Test transcript 1"
        },
        {
            "id": "test-recording-2",
            "created_at": "2026-02-03T00:40:58Z",
            "duration": "02:52",
            "timestamp": "2月3日 08:40",
            "transcript": "Test transcript 2"
        },
        {
            "id": "test-recording-3",
            "created_at": "2025-12-12T17:31:40Z",
            "duration": "04:23",
            "timestamp": "12月13日 01:31",
            "transcript": "Test transcript 3"
        }
    ]
    
    metadata = {"recordings": test_recordings}
    metadata_path = sync_dir / "metadata.json"
    metadata_path.write_text(json.dumps(metadata, ensure_ascii=False), encoding="utf-8")
    
    # Patch SYNC_DIR in app module
    import app as app_module
    original_sync_dir_attr = app_module.SYNC_DIR
    app_module.SYNC_DIR = sync_dir
    
    yield sync_dir
    
    # Cleanup
    app_module.SYNC_DIR = original_sync_dir_attr
    shutil.rmtree(temp_dir)


@pytest.fixture
def test_prompt(temp_db):
    """Create a test prompt in the database"""
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO prompts (id, version, name, text, created_at, is_current, parent_prompt_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "test-prompt-1",
                "v1.0",
                "Test Prompt",
                "You are a helpful assistant. Ask 3 questions based on the recordings.",
                "2026-02-05T10:00:00",
                1,
                None,
            ),
        )
        conn.commit()
    return "test-prompt-1"


@pytest.fixture
def client(temp_db, temp_sync_dir, test_prompt):
    """Create a test client with mocked AI functions"""
    # Mock the AI generation functions to avoid actual API calls
    with patch("app.generate_initial_questions") as mock_questions, \
         patch("app.generate_session_title") as mock_title:
        
        mock_questions.return_value = {
            "role": "assistant",
            "text": "Based on your recordings, I have 3 questions for you..."
        }
        mock_title.return_value = "Test Conversation Title"
        
        yield TestClient(app)


def test_start_conversation_success(client, test_prompt):
    """Test successful conversation start"""
    payload = {
        "prompt_id": test_prompt,
        "recording_ids": ["test-recording-1", "test-recording-2"]
    }
    
    response = client.post("/api/conversations/start", json=payload)
    
    assert response.status_code == 200
    data = response.json()
    assert "session_id" in data
    assert "message" in data
    assert "title" in data
    assert data["message"]["role"] == "assistant"
    assert len(data["session_id"]) > 0


def test_start_conversation_empty_recording_ids(client, test_prompt):
    """Test 400 error when recording_ids is empty"""
    payload = {
        "prompt_id": test_prompt,
        "recording_ids": []
    }
    
    response = client.post("/api/conversations/start", json=payload)
    
    assert response.status_code == 400
    assert "recording_ids is empty" in response.json()["detail"]


def test_start_conversation_missing_recording_ids(client, test_prompt):
    """Test 400 error when recording_ids is missing"""
    payload = {
        "prompt_id": test_prompt
    }
    
    response = client.post("/api/conversations/start", json=payload)
    
    # Pydantic validation should catch this
    assert response.status_code == 422  # Validation error


def test_start_conversation_invalid_recording_ids(client, test_prompt):
    """Test 400 error when recording_ids don't match available recordings"""
    payload = {
        "prompt_id": test_prompt,
        "recording_ids": ["non-existent-recording-1", "non-existent-recording-2"]
    }
    
    response = client.post("/api/conversations/start", json=payload)
    
    assert response.status_code == 400
    assert "No recordings selected" in response.json()["detail"]


def test_start_conversation_partial_invalid_recording_ids(client, test_prompt):
    """Test that conversation starts even if some recording_ids are invalid (only valid ones are used)"""
    payload = {
        "prompt_id": test_prompt,
        "recording_ids": ["test-recording-1", "non-existent-recording"]
    }
    
    # The endpoint only checks if at least one recording is found
    # So this should succeed with only test-recording-1
    response = client.post("/api/conversations/start", json=payload)
    
    assert response.status_code == 200
    data = response.json()
    assert "session_id" in data
    
    # Verify only the valid recording was stored
    session_id = data["session_id"]
    with get_db() as conn:
        row = conn.execute(
            "SELECT recording_ids FROM sessions WHERE id = ?",
            (session_id,)
        ).fetchone()
        stored_ids = json.loads(row["recording_ids"])
        assert "test-recording-1" in stored_ids
        # Note: non-existent-recording is also stored in the DB, but not used in generation


def test_start_conversation_invalid_prompt_id(client):
    """Test 404 error when prompt_id doesn't exist"""
    payload = {
        "prompt_id": "non-existent-prompt",
        "recording_ids": ["test-recording-1"]
    }
    
    response = client.post("/api/conversations/start", json=payload)
    
    assert response.status_code == 404
    assert "Prompt not found" in response.json()["detail"]


def test_start_conversation_missing_prompt_id(client):
    """Test validation error when prompt_id is missing"""
    payload = {
        "recording_ids": ["test-recording-1"]
    }
    
    response = client.post("/api/conversations/start", json=payload)
    
    # Pydantic validation should catch this
    assert response.status_code == 422  # Validation error


def test_start_conversation_invalid_recording_ids_type(client, test_prompt):
    """Test 400 error when recording_ids is not a list"""
    # This test checks the type validation in the endpoint
    # Note: Pydantic will catch this first, but we test the endpoint's explicit check
    payload = {
        "prompt_id": test_prompt,
        "recording_ids": "not-a-list"  # Should be caught by Pydantic
    }
    
    response = client.post("/api/conversations/start", json=payload)
    
    # Pydantic should catch this as validation error
    assert response.status_code == 422


def test_start_conversation_single_recording(client, test_prompt):
    """Test successful conversation start with single recording"""
    payload = {
        "prompt_id": test_prompt,
        "recording_ids": ["test-recording-1"]
    }
    
    response = client.post("/api/conversations/start", json=payload)
    
    assert response.status_code == 200
    data = response.json()
    assert "session_id" in data
    assert "message" in data


def test_start_conversation_all_recordings(client, test_prompt):
    """Test successful conversation start with all available recordings"""
    payload = {
        "prompt_id": test_prompt,
        "recording_ids": ["test-recording-1", "test-recording-2", "test-recording-3"]
    }
    
    response = client.post("/api/conversations/start", json=payload)
    
    assert response.status_code == 200
    data = response.json()
    assert "session_id" in data
    assert "message" in data


def test_start_conversation_creates_session_in_db(client, test_prompt):
    """Test that starting a conversation creates a session in the database"""
    payload = {
        "prompt_id": test_prompt,
        "recording_ids": ["test-recording-1"]
    }
    
    response = client.post("/api/conversations/start", json=payload)
    assert response.status_code == 200
    
    session_id = response.json()["session_id"]
    
    # Verify session exists in database
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM sessions WHERE id = ?",
            (session_id,)
        ).fetchone()
        
        assert row is not None
        assert row["prompt_id"] == test_prompt
        assert json.loads(row["recording_ids"]) == ["test-recording-1"]
        assert json.loads(row["conversation_log"]) is not None


def test_start_conversation_with_none_recording_ids(client, test_prompt):
    """Test handling of None recording_ids (should be caught by Pydantic)"""
    # This should be caught by Pydantic validation before reaching the endpoint
    payload = {
        "prompt_id": test_prompt,
        "recording_ids": None
    }
    
    response = client.post("/api/conversations/start", json=payload)
    # Pydantic should reject None
    assert response.status_code == 422


def test_start_conversation_with_empty_string_recording_ids(client, test_prompt):
    """Test handling edge case with empty string in recording_ids list"""
    payload = {
        "prompt_id": test_prompt,
        "recording_ids": [""]  # Empty string ID
    }
    
    response = client.post("/api/conversations/start", json=payload)
    # Should fail because empty string won't match any recording
    assert response.status_code == 400
    assert "No recordings selected" in response.json()["detail"]


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
