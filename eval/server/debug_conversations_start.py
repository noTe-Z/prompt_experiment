#!/usr/bin/env python3
"""Debug script to test /api/conversations/start endpoint manually"""

import json
import sys
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent))

from app import app, init_db, seed_prompts, load_recordings_from_sync, get_db
from fastapi.testclient import TestClient

def debug_endpoint():
    """Debug the conversations/start endpoint"""
    print("=" * 60)
    print("Debugging /api/conversations/start endpoint")
    print("=" * 60)
    
    # Initialize database
    print("\n1. Initializing database...")
    try:
        init_db()
        seed_prompts()
        print("✓ Database initialized")
    except Exception as e:
        print(f"✗ Database initialization failed: {e}")
        return
    
    # Check recordings
    print("\n2. Checking recordings...")
    try:
        recordings = load_recordings_from_sync()
        print(f"✓ Loaded {len(recordings)} recordings")
        if recordings:
            print(f"  Available recording IDs:")
            for rec in recordings[:5]:
                print(f"    - {rec.get('id', 'N/A')}")
        else:
            print("  ⚠ No recordings found!")
    except Exception as e:
        print(f"✗ Failed to load recordings: {e}")
        return
    
    # Check prompts
    print("\n3. Checking prompts...")
    try:
        with get_db() as conn:
            rows = conn.execute("SELECT id, name FROM prompts LIMIT 5").fetchall()
            print(f"✓ Found {len(rows)} prompts")
            if rows:
                print("  Available prompt IDs:")
                for row in rows:
                    print(f"    - {row['id']}: {row['name']}")
            else:
                print("  ⚠ No prompts found!")
    except Exception as e:
        print(f"✗ Failed to check prompts: {e}")
        return
    
    # Test the endpoint
    print("\n4. Testing endpoint...")
    if not recordings:
        print("  ⚠ Skipping endpoint test - no recordings available")
        return
    
    if not rows:
        print("  ⚠ Skipping endpoint test - no prompts available")
        return
    
    client = TestClient(app)
    
    # Test case 1: Valid request
    print("\n  Test 1: Valid request")
    payload = {
        "prompt_id": rows[0]["id"],
        "recording_ids": [recordings[0]["id"]]
    }
    print(f"    Payload: {json.dumps(payload, indent=2)}")
    
    try:
        response = client.post("/api/conversations/start", json=payload)
        print(f"    Status: {response.status_code}")
        if response.status_code == 200:
            data = response.json()
            print(f"    ✓ Success! Session ID: {data.get('session_id', 'N/A')}")
        else:
            print(f"    ✗ Failed: {response.text}")
    except Exception as e:
        print(f"    ✗ Exception: {e}")
    
    # Test case 2: Empty recording_ids
    print("\n  Test 2: Empty recording_ids")
    payload = {
        "prompt_id": rows[0]["id"],
        "recording_ids": []
    }
    try:
        response = client.post("/api/conversations/start", json=payload)
        print(f"    Status: {response.status_code}")
        if response.status_code == 400:
            print(f"    ✓ Correctly rejected: {response.json().get('detail', 'N/A')}")
        else:
            print(f"    ⚠ Unexpected status: {response.text}")
    except Exception as e:
        print(f"    ✗ Exception: {e}")
    
    # Test case 3: Invalid recording_ids
    print("\n  Test 3: Invalid recording_ids")
    payload = {
        "prompt_id": rows[0]["id"],
        "recording_ids": ["non-existent-id"]
    }
    try:
        response = client.post("/api/conversations/start", json=payload)
        print(f"    Status: {response.status_code}")
        if response.status_code == 400:
            print(f"    ✓ Correctly rejected: {response.json().get('detail', 'N/A')}")
        else:
            print(f"    ⚠ Unexpected status: {response.text}")
    except Exception as e:
        print(f"    ✗ Exception: {e}")
    
    # Test case 4: Invalid prompt_id
    print("\n  Test 4: Invalid prompt_id")
    payload = {
        "prompt_id": "non-existent-prompt",
        "recording_ids": [recordings[0]["id"]]
    }
    try:
        response = client.post("/api/conversations/start", json=payload)
        print(f"    Status: {response.status_code}")
        if response.status_code == 404:
            print(f"    ✓ Correctly rejected: {response.json().get('detail', 'N/A')}")
        else:
            print(f"    ⚠ Unexpected status: {response.text}")
    except Exception as e:
        print(f"    ✗ Exception: {e}")
    
    print("\n" + "=" * 60)
    print("Debug complete")
    print("=" * 60)


if __name__ == "__main__":
    debug_endpoint()
