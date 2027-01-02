"""Compatibility entry point for existing private launchers. Use native_mysql.py in new scripts."""
from native_mysql import LOCAL, ROOT, backup, cli, config, connection, environment, main, run

if __name__ == "__main__":
    cli()
