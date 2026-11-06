#!/usr/bin/env python3
"""Build the standalone kit the QA team installs instead of cloning the repo.

Usage: python .claude/skills/revise-xray-test-case/scripts/pack-kit.py [--out dist]

The kit copies the repo's layout for just the files the skill touches (the skill, the GRA-3859
report and Excel workbook, and storefronts.ts), so every relative path in SKILL.md and the scripts
works unchanged.
kit-manifest.json records a hash of each skill file, which handoff.py uses to find what changed.
"""
import datetime
import hashlib
import io
import json
import os
import subprocess
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL_DIR = os.path.dirname(HERE)
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
SKILL_REL = os.path.relpath(SKILL_DIR, REPO).replace(os.sep, '/')
REPORT_REL = 'Guideline/GRA-3859-e2e-traceability.html'
WORKBOOK_REL = 'Guideline/GRA-3859-proposed-xray-steps.xlsx'
STOREFRONTS_REL = 'src/data/ecommerce/storefronts.ts'
SKIP_FILES = {'pack-kit.py'}
SKIP_DIRS = {'__pycache__', 'node_modules'}
TOP = 'xray-revision-kit'

README = """GRA-3859 Xray revision kit
==========================

Everything needed to run the revise-xray-test-case skill without the playwright-typescript repo.

Set up once (in this folder):
  npm install
  npx playwright install chromium
  python -m pip install -r requirements.txt

Then open Claude Code in this folder and type:
  /revise-xray-test-case TEST-902

Export the Excel workbook (close it in Excel first):
  python .claude/skills/revise-xray-test-case/scripts/export-proposed-xlsx.py Guideline/GRA-3859-e2e-traceability.html Guideline/GRA-3859-proposed-xray-steps.xlsx

When a card is finished, Claude runs the handoff script. Send handoff/<KEY>.zip to Lincoln.

Kit built {built} from commit {commit}.
"""


def sha256(path):
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def skill_files():
    for root, dirs, files in os.walk(SKILL_DIR):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
        for name in sorted(files):
            if name in SKIP_FILES or name.endswith('.pyc'):
                continue
            full = os.path.join(root, name)
            yield full, os.path.relpath(full, REPO).replace(os.sep, '/')


def git_commit():
    try:
        sha = subprocess.run(['git', 'rev-parse', '--short', 'HEAD'], cwd=REPO, capture_output=True, text=True, check=True).stdout.strip()
        dirty = subprocess.run(['git', 'status', '--porcelain', '--', SKILL_REL, REPORT_REL], cwd=REPO, capture_output=True, text=True).stdout.strip()
        return sha + (' plus uncommitted changes' if dirty else '')
    except (OSError, subprocess.CalledProcessError):
        return 'unknown'


def playwright_version():
    installed = os.path.join(REPO, 'node_modules', '@playwright', 'test', 'package.json')
    if os.path.exists(installed):
        return json.load(io.open(installed, encoding='utf-8'))['version']
    spec = json.load(io.open(os.path.join(REPO, 'package.json'), encoding='utf-8'))['devDependencies']['@playwright/test']
    return spec.lstrip('^~')


def openpyxl_version():
    try:
        import openpyxl
        return openpyxl.__version__
    except ImportError:
        return '3.1.5'


def main():
    out_dir = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else os.path.join(REPO, 'dist')
    os.makedirs(out_dir, exist_ok=True)
    built = datetime.date.today().isoformat()
    commit = git_commit()

    files = list(skill_files())
    manifest = {
        'built': built,
        'commit': commit,
        'report': REPORT_REL,
        'skill': SKILL_REL,
        'files': {rel: sha256(full) for full, rel in files},
    }
    package = {
        'name': 'xray-revision-kit',
        'private': True,
        'description': 'Standalone kit for the revise-xray-test-case skill',
        'devDependencies': {'@playwright/test': playwright_version()},
    }

    # The time keeps same-day kits apart, and a zip that is still open elsewhere is never overwritten.
    zip_path = os.path.join(out_dir, f'{TOP}-{datetime.datetime.now():%Y-%m-%d-%H%M}.zip')
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as z:
        for full, rel in files:
            z.write(full, f'{TOP}/{rel}')
        for rel in (REPORT_REL, WORKBOOK_REL, STOREFRONTS_REL):
            z.write(os.path.join(REPO, rel), f'{TOP}/{rel}')
        z.writestr(f'{TOP}/package.json', json.dumps(package, indent=2) + '\n')
        z.writestr(f'{TOP}/requirements.txt', f'openpyxl=={openpyxl_version()}\n')
        z.writestr(f'{TOP}/kit-manifest.json', json.dumps(manifest, indent=2) + '\n')
        z.writestr(f'{TOP}/README.txt', README.format(built=built, commit=commit))

    print(f'wrote {zip_path}')
    print(f'  {len(files)} skill files, report, workbook, storefronts.ts, @playwright/test {package["devDependencies"]["@playwright/test"]}, openpyxl {openpyxl_version()}')
    print(f'  commit {commit}')


if __name__ == '__main__':
    main()
