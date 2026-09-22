"""
CivicSense Image Loading and Validation Utilities for Vision AI Evaluation

Provides robust utilities to:
1. Load image bytes from filesystem with path validation.
2. Convert image bytes/files to Base64 strings for Ollama multimodal API.
3. Validate image file existence, size constraints, allowed extensions, and magic numbers.
4. Extract safe metadata without executing unsafe decompression.
"""

import base64
from pathlib import Path
from typing import Union, Tuple, Optional, Dict, Any

ALLOWED_VISION_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
DEFAULT_MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB limit for evaluation

# Standard image file signatures (magic bytes)
MAGIC_SIGNATURES = {
    "jpeg": b"\xff\xd8\xff",
    "png": b"\x89PNG\r\n\x1a\n",
    "webp_riff": b"RIFF",
    "webp_tag": b"WEBP",
}


def load_image_bytes(image_path: Union[str, Path]) -> bytes:
    """
    Reads raw bytes from the given image path.
    Raises FileNotFoundError if file does not exist.
    Raises ValueError if path points to a directory or is an empty file.
    """
    path = Path(image_path).resolve()
    if not path.exists():
        raise FileNotFoundError(f"Image file not found: {path}")
    if not path.is_file():
        raise ValueError(f"Path is not a regular file: {path}")

    data = path.read_bytes()
    if len(data) == 0:
        raise ValueError(f"Image file is empty (0 bytes): {path}")

    return data


def encode_image_to_base64(image_bytes: bytes) -> str:
    """
    Encodes raw image bytes into a clean ASCII base64 string.
    Raises ValueError if image_bytes is empty.
    """
    if not image_bytes:
        raise ValueError("Cannot encode empty image bytes to base64")
    return base64.b64encode(image_bytes).decode("ascii")


def encode_image_file_to_base64(image_path: Union[str, Path]) -> str:
    """
    Convenience function that loads an image from disk and converts to base64 string.
    """
    raw_bytes = load_image_bytes(image_path)
    return encode_image_to_base64(raw_bytes)


def detect_image_format(data: bytes) -> Optional[str]:
    """
    Detects basic image format using file magic numbers.
    Supports JPEG, PNG, and WebP.
    """
    if len(data) < 12:
        return None

    if data.startswith(MAGIC_SIGNATURES["jpeg"]):
        return "jpeg"
    if data.startswith(MAGIC_SIGNATURES["png"]):
        return "png"
    if data.startswith(MAGIC_SIGNATURES["webp_riff"]) and data[8:12] == MAGIC_SIGNATURES["webp_tag"]:
        return "webp"

    return None


def validate_image_file(
    image_path: Union[str, Path],
    max_size_bytes: int = DEFAULT_MAX_IMAGE_SIZE_BYTES,
) -> Tuple[bool, Optional[str]]:
    """
    Performs comprehensive safety and format validation on an image file.
    Returns: (is_valid, error_message)
    """
    try:
        path = Path(image_path).resolve()
        if not path.exists():
            return False, f"Image file does not exist: {path}"
        if not path.is_file():
            return False, f"Path is not a regular file: {path}"

        ext = path.suffix.lower()
        if ext not in ALLOWED_VISION_EXTENSIONS:
            return False, f"Disallowed file extension '{ext}'. Allowed: {sorted(ALLOWED_VISION_EXTENSIONS)}"

        file_size = path.stat().st_size
        if file_size == 0:
            return False, f"Image file is empty (0 bytes): {path}"
        if file_size > max_size_bytes:
            return (
                False,
                f"Image file size ({file_size} bytes) exceeds limit of {max_size_bytes} bytes",
            )

        # Inspect header bytes for binary spoofing
        header = path.read_bytes()[:16]
        detected = detect_image_format(header)
        if not detected:
            return False, f"Image binary signature does not match allowed JPEG, PNG, or WebP formats"

        # Check that extension aligns with binary signature
        if detected == "jpeg" and ext not in {".jpg", ".jpeg"}:
            return False, f"JPEG file has mismatched extension '{ext}'"
        if detected == "png" and ext != ".png":
            return False, f"PNG file has mismatched extension '{ext}'"
        if detected == "webp" and ext != ".webp":
            return False, f"WebP file has mismatched extension '{ext}'"

        return True, None

    except Exception as exc:
        return False, f"Error validating image: {str(exc)}"


def get_image_metadata(image_path: Union[str, Path]) -> Dict[str, Any]:
    """
    Extracts high-level file metadata safely.
    """
    path = Path(image_path).resolve()
    if not path.exists():
        raise FileNotFoundError(f"Image not found: {path}")

    raw_bytes = load_image_bytes(path)
    detected_format = detect_image_format(raw_bytes[:16])

    mime_map = {
        "jpeg": "image/jpeg",
        "png": "image/png",
        "webp": "image/webp",
    }

    return {
        "filename": path.name,
        "path": str(path),
        "size_bytes": len(raw_bytes),
        "extension": path.suffix.lower(),
        "detected_format": detected_format,
        "mime_type": mime_map.get(detected_format or "", "application/octet-stream"),
    }
