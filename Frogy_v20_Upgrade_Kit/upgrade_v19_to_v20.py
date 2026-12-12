#!/usr/bin/env python3
"""Safe additive Frogy v20 PC mode installer for a local v19.1 source folder."""
from pathlib import Path
import argparse, shutil, sys

p = argparse.ArgumentParser(description='Add Frogy v20 PC game into existing v19.1 source.')
p.add_argument('source_folder', help='Folder containing package.json and public/index.html')
args = p.parse_args()
root = Path(args.source_folder).expanduser().resolve()
public = root / 'public'
index = public / 'index.html'
if not (root/'package.json').is_file() or not index.is_file():
    sys.exit('ERROR: Choose the source folder with package.json and public/index.html. No files changed.')
kit = Path(__file__).resolve().parent / 'public'
original = index.read_text(encoding='utf-8')
tag = '<script src="/v20-launcher.js?v=20" defer></script>'
if '</head>' not in original.lower():
    sys.exit('ERROR: Missing </head> in public/index.html. No files changed.')
backup = public / 'index.html.bak.v19.1'
if not backup.exists(): backup.write_text(original, encoding='utf-8')
shutil.copytree(kit/'pc',public/'pc',dirs_exist_ok=True)
shutil.copy2(kit/'v20-launcher.js',public/'v20-launcher.js')
if 'v20-launcher.js' not in original:
    loc = original.lower().find('</head>')
    updated = original[:loc] + tag + '\n' + original[loc:]
    index.write_text(updated, encoding='utf-8')
print('DONE: PC game added to',root)
print('Next: commit files to GitHub and deploy. Local source is not hosted automatically.')
