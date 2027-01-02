"""Private database files shared by the setup, native MySQL and browser tools."""
from pathlib import Path


def database_directory(root):
    return Path(root) / ".local" / "db"
