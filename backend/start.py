"""Cross-platform launcher. Install outside the extension and keep future runs offline."""
import os
from pathlib import Path
import subprocess
import sys
import venv


def main():
    if sys.version_info < (3, 11):
        raise SystemExit('Cần Python 3.11 trở lên.')
    here = Path(__file__).resolve().parent
    env = Path.home() / '.zyno' / f'cpu-{sys.version_info.major}.{sys.version_info.minor}'
    python = env / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
    packages = here / 'requirements.txt'
    marker = env / 'installed.txt'
    args = sys.argv[1:]
    if not (python.is_file() and marker.is_file() and marker.read_bytes() == packages.read_bytes()):
        if '--install' not in args:
            raise SystemExit('Lần đầu hãy chạy python backend/start.py --install')
        venv.EnvBuilder(with_pip=True).create(env)
        subprocess.run([str(python), '-m', 'pip', 'install', '--disable-pip-version-check',
                        '-r', str(packages)], check=True)
        marker.write_bytes(packages.read_bytes())
    try:
        return subprocess.call([str(python), '-B', str(here / 'run.py'), *args])
    except KeyboardInterrupt:
        return 0


if __name__ == '__main__':
    sys.exit(main())
