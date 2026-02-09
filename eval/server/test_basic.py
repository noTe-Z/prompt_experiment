#!/usr/bin/env python3
"""Basic functionality test for the prompt experiment platform"""

import os
import sys
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent))

def test_imports():
    """Test that all imports work"""
    print("Testing imports...")
    try:
        from app import app, init_db, seed_prompts, load_recordings_from_sync
        print("✓ All imports successful")
        return True
    except Exception as e:
        print(f"✗ Import failed: {e}")
        return False

def test_config():
    """Test configuration loading"""
    print("\nTesting configuration...")
    try:
        from app import OPENAI_API_KEY, OPENAI_MODEL, OPENAI_BASE_URL
        print(f"✓ Configuration loaded")
        print(f"  - Model: {OPENAI_MODEL}")
        print(f"  - Base URL: {OPENAI_BASE_URL}")
        print(f"  - API Key set: {'Yes' if OPENAI_API_KEY else 'No (set OPENAI_API_KEY in .env)'}")
        return True
    except Exception as e:
        print(f"✗ Configuration test failed: {e}")
        return False

def test_data_loading():
    """Test data loading functions"""
    print("\nTesting data loading...")
    try:
        from app import load_recordings_from_sync
        recordings = load_recordings_from_sync()
        print(f"✓ Loaded {len(recordings)} sample recordings")
        if recordings:
            print(f"  - First recording ID: {recordings[0].get('id', 'N/A')}")
        return True
    except Exception as e:
        print(f"✗ Data loading failed: {e}")
        return False

def test_database():
    """Test database initialization"""
    print("\nTesting database...")
    try:
        from app import init_db, get_db
        init_db()
        conn = get_db()
        cursor = conn.execute("SELECT name FROM sqlite_master WHERE type='table'")
        tables = [row[0] for row in cursor.fetchall()]
        print(f"✓ Database initialized with tables: {', '.join(tables)}")
        conn.close()
        return True
    except Exception as e:
        print(f"✗ Database test failed: {e}")
        return False

def main():
    """Run all tests"""
    print("=" * 50)
    print("Prompt Experiment Platform - Basic Tests")
    print("=" * 50)
    
    # Set a test API key if not set (to avoid errors)
    if not os.getenv("OPENAI_API_KEY"):
        os.environ["OPENAI_API_KEY"] = "test-key-for-testing"
        print("\n⚠ Using test API key (set OPENAI_API_KEY in .env for real usage)")
    
    tests = [
        test_imports,
        test_config,
        test_data_loading,
        test_database,
    ]
    
    results = []
    for test in tests:
        try:
            result = test()
            results.append(result)
        except Exception as e:
            print(f"✗ Test {test.__name__} crashed: {e}")
            results.append(False)
    
    print("\n" + "=" * 50)
    print(f"Tests passed: {sum(results)}/{len(results)}")
    print("=" * 50)
    
    if all(results):
        print("\n✓ All basic tests passed!")
        return 0
    else:
        print("\n✗ Some tests failed")
        return 1

if __name__ == "__main__":
    sys.exit(main())
