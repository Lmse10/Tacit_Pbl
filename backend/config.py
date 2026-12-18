"""Backend configuration for AI and future audio transcription."""

import os
from pathlib import Path
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent

load_dotenv(BACKEND_DIR / ".env")
load_dotenv(PROJECT_ROOT / ".env")

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")
GROQ_WHISPER_MODEL = os.getenv("GROQ_WHISPER_MODEL", "whisper-large-v3")

SUPPORTED_AUDIO_CONTENT_TYPES = {
    "audio/mpeg": {".mp3"},
    "audio/wav": {".wav"},
    "audio/mp4": {".m4a", ".mp4"},
    "audio/webm": {".webm"},
    "audio/ogg": {".ogg"},
    "audio/flac": {".flac"},
}

MAX_AUDIO_FILE_SIZE_BYTES = 25 * 1024 * 1024  # Groq Whisper standard 25 MB limit
