# Test Suite for `/api/conversations/start` Endpoint

This directory contains comprehensive tests for the "开始新对话" (Start New Conversation) functionality.

## Test Files

### `test_conversations_start.py`
Comprehensive pytest test suite covering all scenarios for the `/api/conversations/start` endpoint.

### `debug_conversations_start.py`
Manual debug script to test the endpoint and diagnose issues.

## Running Tests

### Install Dependencies
```bash
pip install pytest
# or
pip install -r requirements.txt
```

### Run All Tests
```bash
python3 -m pytest test_conversations_start.py -v
```

### Run Specific Test
```bash
python3 -m pytest test_conversations_start.py::test_start_conversation_success -v
```

### Run Debug Script
```bash
python3 debug_conversations_start.py
```

## Test Coverage

The test suite covers the following scenarios:

### ✅ Success Cases
1. **Successful conversation start** - Valid prompt_id and recording_ids
2. **Single recording** - Starting with one recording
3. **Multiple recordings** - Starting with multiple recordings
4. **Database persistence** - Verifies session is saved to database

### ❌ Error Cases (400 Bad Request)
1. **Empty recording_ids** - Returns 400 with "recording_ids is empty"
2. **Invalid recording_ids** - Returns 400 when IDs don't match available recordings
3. **Partial invalid IDs** - Handles mixed valid/invalid IDs (uses valid ones)
4. **Empty string IDs** - Handles edge case of empty string in list

### ❌ Error Cases (404 Not Found)
1. **Invalid prompt_id** - Returns 404 when prompt doesn't exist

### ❌ Validation Errors (422)
1. **Missing recording_ids** - Pydantic validation error
2. **Missing prompt_id** - Pydantic validation error
3. **Invalid type** - recording_ids not a list
4. **None value** - recording_ids is None

## Common 400 Error Causes

If you're seeing `400 Bad Request` errors, check:

1. **Empty recording_ids**: Ensure at least one recording is selected
2. **Invalid recording IDs**: Verify the IDs match what's available in `metadata.json`
3. **Recording IDs not loaded**: Check that `load_recordings_from_sync()` is returning recordings
4. **Prompt not found**: Verify the prompt_id exists in the database

## Debugging Tips

1. **Check logs**: The endpoint logs available and requested recording IDs
2. **Use debug script**: Run `debug_conversations_start.py` to see what's available
3. **Verify data**: Check that recordings are loaded from the sync directory
4. **Check database**: Ensure prompts exist in the database

## Example Test Output

```
test_conversations_start.py::test_start_conversation_success PASSED
test_conversations_start.py::test_start_conversation_empty_recording_ids PASSED
test_conversations_start.py::test_start_conversation_invalid_recording_ids PASSED
...
======================== 13 passed, 2 warnings in 0.18s ========================
```

## Integration with CI/CD

Add to your CI pipeline:
```yaml
- name: Test conversations/start endpoint
  run: |
    cd eval/server
    python3 -m pytest test_conversations_start.py -v
```
