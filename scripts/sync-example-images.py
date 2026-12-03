#!/usr/bin/env python3
"""Gleicht die eigenen Image-Tags des Beispiels mit Version und Linie ab."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile


def snapshot(path: Path):
    """Liest eine reguläre Datei und erhält ihre Identität für den Schreibvergleich."""
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        before = os.fstat(descriptor)
        if not stat.S_ISREG(before.st_mode):
            raise ValueError(f'Keine reguläre Datei: {path}')
        with os.fdopen(descriptor, 'rb', closefd=False) as source:
            data = source.read()
        after = os.fstat(descriptor)
        identity = lambda value: (value.st_dev, value.st_ino, value.st_size, value.st_mtime_ns, value.st_ctime_ns, value.st_mode)
        if identity(before) != identity(after):
            raise ValueError(f'Die Datei änderte sich beim Lesen: {path}')
        return data, identity(after)
    finally:
        os.close(descriptor)


def unchanged(path: Path, previous):
    if snapshot(path) != previous:
        raise ValueError(f'Die Datei wurde inzwischen geändert und bleibt erhalten: {path}')


def git_output(root: Path, arguments):
    try:
        result = subprocess.run(['git', '-C', str(root), *arguments], check=False,
                                capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.TimeoutExpired):
        return ''
    return result.stdout.strip() if result.returncode == 0 else ''


def source_branch(root: Path) -> str:
    """Erhält Entwicklungszweige und liest eine belegte Linie auch ohne ausgecheckten Zweig."""
    branch = git_output(root, ['branch', '--show-current'])
    if branch:
        return branch
    current = git_output(root, ['rev-parse', 'HEAD'])
    if current and os.environ.get('GITHUB_SHA') == current and os.environ.get('GITHUB_REF_NAME'):
        return os.environ['GITHUB_REF_NAME']
    tag = git_output(root, ['describe', '--tags', '--exact-match', 'HEAD'])
    if tag:
        return tag
    references = git_output(root, ['for-each-ref', '--format=%(refname)', '--points-at=HEAD', 'refs/heads', 'refs/remotes'])
    lines = set()
    for reference in references.splitlines():
        if reference.startswith('refs/heads/'):
            name = reference.removeprefix('refs/heads/')
        elif reference.startswith('refs/remotes/') and '/' in reference.removeprefix('refs/remotes/'):
            name = reference.removeprefix('refs/remotes/').split('/', 1)[1]
        else:
            continue
        match = re.fullmatch(r'(?:new-|nc)(\d+)', name)
        if match:
            lines.add(match.group(1))
    return 'nc' + next(iter(lines)) if len(lines) == 1 else ''


def line_suffix(root: Path, branch: str) -> str:
    """Bestimmt den Zusatz für Updater und Compose-Vertrag aus derselben Zuordnung."""
    major = re.fullmatch(r'(?:new-|nc)(\d+)(?:-v\d+\.\d+\.\d+)?', branch)
    if major:
        return '-nc' + major.group(1)
    if branch in ('new', 'master') or re.fullmatch(r'v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?', branch):
        return ''
    dockerfile = root / 'Dockerfile.php-fpm'
    if not dockerfile.exists():
        return ''
    source, _ = snapshot(dockerfile)
    matches = re.findall(r'^FROM mwaeckerlin/nextcloud:php-fpm-nc(\d+)(?:\s+AS\s+\S+)?\s*$', source.decode(), re.M | re.I)
    return '-nc' + matches[-1] if matches else ''


def synchronize(root: Path, branch: str, check: bool, stage: bool = False, print_suffix: bool = False) -> bool:
    root = root.resolve(strict=True)
    if (root / 'example').is_symlink():
        raise ValueError('Das Beispielverzeichnis darf kein symbolischer Link sein')
    # Alle Aufrufer sperren denselben Verzeichnis-Inode vor dem ersten Lesen.
    descriptor = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(descriptor, fcntl.LOCK_EX)
        return synchronize_locked(root, branch, check, stage, print_suffix)
    finally:
        os.close(descriptor)


def synchronize_locked(root: Path, branch: str, check: bool, stage: bool, print_suffix: bool) -> bool:
    if branch is None:
        branch = source_branch(root)
    version_path = root / 'package.json'
    version_snapshot = snapshot(version_path)
    version = json.loads(version_snapshot[0])['version']
    if not isinstance(version, str) or not re.fullmatch(r'\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?', version):
        raise ValueError('Die Version in package.json muss eine semantische Version sein')
    suffix = line_suffix(root, branch)
    if print_suffix:
        print(suffix)
        return True
    zusatz = f'mit Nextcloud-Zusatz {suffix}' if suffix else 'ohne Nextcloud-Zusatz'
    pattern = re.compile(
        r'(?m)^(\s*image:\s*["\']?mwaeckerlin/parliament-winterthur-tool:)'
        r'(nginx|php-fpm|realtime)'
        r'(?:-nc\d+)?(?:-v[0-9A-Za-z.+-]+)?(?=["\']?\s*(?:#.*)?$)'
    )
    files = [root / 'example/docker-compose.yml', *sorted((root / 'example').glob('docker-compose.*.yml'))]
    updates = []
    total = 0
    for path in files:
        previous = snapshot(path)
        text = previous[0].decode('utf-8')
        updated, count = pattern.subn(lambda match: match[1] + match[2] + suffix + '-v' + version, text)
        total += count
        if text != updated:
            updates.append((path, previous, updated))
    if total == 0:
        raise ValueError('Das Beispiel enthält keine eigenen Parlwin-Images')
    unchanged(version_path, version_snapshot)
    if not updates:
        print(f'Die Image-Tags entsprechen Version {version} {zusatz}.')
        return True
    if check:
        print(f'Die Image-Tags weichen von Version {version} {zusatz} ab. npm run sync:examples gleicht sie ab.', file=sys.stderr)
        return False
    for path, previous, _ in updates:
        unchanged(path, previous)
    for path, previous, updated in updates:
        output, temporary = tempfile.mkstemp(prefix=path.name + '.', dir=path.parent)
        try:
            with os.fdopen(output, 'w') as target:
                target.write(updated)
                target.flush()
                os.fsync(target.fileno())
            os.chmod(temporary, stat.S_IMODE(previous[1][-1]))
            unchanged(version_path, version_snapshot)
            unchanged(path, previous)
            os.replace(temporary, path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)
    if stage and os.environ.get('npm_config_git_tag_version', 'true').lower() not in ('', 'false') and git_output(root, ['rev-parse', '--is-inside-work-tree']) == 'true':
        result = subprocess.run(['git', '-C', str(root), 'add', '--', *[str(path.relative_to(root)) for path, _, _ in updates]],
                                check=False, capture_output=True, text=True, timeout=10)
        if result.returncode != 0:
            raise ValueError(f'Die aktualisierten eigenen Beispiele konnten nicht in den Git-Index aufgenommen werden ({result.returncode}): {result.stderr.strip()}')
    print(f'{total} eigene Image-Tags entsprechen nun Version {version} {zusatz}.')
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--branch')
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--stage', action='store_true', help='Nimmt geänderte eigene Beispiele in den Git-Index für npm version auf')
    parser.add_argument('--print-suffix', action='store_true', help='Gibt den tatsächlich ermittelten Nextcloud-Zusatz ohne Dateiänderung aus')
    args = parser.parse_args()
    try:
        return 0 if synchronize(args.root, args.branch, args.check, args.stage, args.print_suffix) else 1
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        print(f'Die Image-Tags konnten nicht abgeglichen werden: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
