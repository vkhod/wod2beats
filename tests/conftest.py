"""Test environment: fixed, deterministic settings so tests never touch real
secrets or the dev SQLite file. Set before anything imports app.config, since
Settings() is instantiated once at import time."""
import os
import tempfile

os.environ["ANTHROPIC_API_KEY"] = "test-anthropic-key"
os.environ["GOOGLE_CLIENT_ID"] = "test-client-id"
os.environ["GOOGLE_CLIENT_SECRET"] = "test-client-secret"
os.environ["APP_PASSWORD"] = "test-password"
os.environ["APP_API_KEY"] = "test-api-key"
os.environ["DB_PATH"] = os.path.join(tempfile.gettempdir(), "wod2beats_test.db")
