"""Filesystem paths for user-uploaded profile images."""

from pathlib import Path


def profile_photo_path(upload_dir: Path, user_id: int) -> Path:
    """Return the extension-free base path used for one account's profile photo."""
    return upload_dir / "profile_photos" / f"user_{user_id}"
