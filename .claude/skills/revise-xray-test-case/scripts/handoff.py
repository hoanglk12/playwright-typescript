#!/usr/bin/env python3
"""Bundle one finished card from the standalone kit so Lincoln can merge it into the repo.

Usage: python .claude/skills/revise-xray-test-case/scripts/handoff.py <TEST-KEY>

Writes handoff/<KEY>.zip next to package.json, holding:
  <KEY>/block.html        the card's Proposed Xray steps block, ready for splice-card.py
  <KEY>/skill/...         skill files added or changed since the kit was built (new collectors, SKILL.md gotchas)
  <KEY>/HANDOFF.txt       what's inside and how to apply it
"""
import datetime
import hashlib
import io
import json
import os
import re
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL_DIR = os.path.dirname(HERE)
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
PROPOSED = "<details class='xsteps proposed' open>"


def sha256(path):
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    key = sys.argv[1]
    manifest_path = os.path.join(ROOT, 'kit-manifest.json')
    if not os.path.exists(manifest_path):
        sys.exit('kit-manifest.json not found: handoff.py only runs inside the standalone kit')
    manifest = json.load(io.open(manifest_path, encoding='utf-8'))

    raw = io.open(os.path.join(ROOT, manifest['report']), encoding='utf-8', newline='').read()
    match = re.search(r"<article class='test' id='%s'" % re.escape(key), raw)
    if not match:
        sys.exit(f'no card with id {key}')
    card = raw[match.start():raw.index('</article>', match.start())]
    if PROPOSED not in card:
        sys.exit(f'{key} has no Proposed Xray steps block yet')
    i = card.index(PROPOSED)
    block = card[i:card.index('</details>', i) + len('</details>')]

    added, changed = [], []
    for root, dirs, files in os.walk(SKILL_DIR):
        dirs[:] = sorted(d for d in dirs if d not in ('__pycache__', 'node_modules'))
        for name in sorted(files):
            if name.endswith('.pyc'):
                continue
            full = os.path.join(root, name)
            rel = os.path.relpath(full, ROOT).replace(os.sep, '/')
            old = manifest['files'].get(rel)
            if old is None:
                added.append((full, rel))
            elif old != sha256(full):
                changed.append((full, rel))

    note = [
        f'Handoff for {key}, made {datetime.datetime.now():%Y-%m-%d %H:%M} from the kit built {manifest["built"]} ({manifest["commit"]}).',
        '',
        'Apply in the playwright-typescript repo:',
        f'  python {manifest["skill"]}/scripts/splice-card.py {manifest["report"]} {key} <unzipped>/{key}/block.html',
        f'  node {manifest["skill"]}/scripts/check-card.mjs {manifest["report"]} {key}',
        '',
        'New skill files (copy them in as they are):',
        *([f'  {rel}' for _, rel in added] or ['  none']),
        '',
        'Changed skill files (merge by hand: the repo copy may have moved on since the kit was built):',
        *([f'  {rel}' for _, rel in changed] or ['  none']),
    ]

    out_dir = os.path.join(ROOT, 'handoff')
    os.makedirs(out_dir, exist_ok=True)
    zip_path = os.path.join(out_dir, f'{key}.zip')
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr(f'{key}/block.html', block + '\n')
        for full, rel in added + changed:
            z.write(full, f'{key}/skill/{rel}')
        z.writestr(f'{key}/HANDOFF.txt', '\n'.join(note) + '\n')

    print(f'wrote {zip_path}')
    print(f'  block: {len(block)} characters')
    print(f'  new skill files: {len(added)}, changed: {len(changed)}')


if __name__ == '__main__':
    main()
