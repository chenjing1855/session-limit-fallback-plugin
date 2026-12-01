from pathlib import Path
import hashlib
import json
import re
import shutil
import stat
import subprocess
import zipfile

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / 'plugin.json').read_text())
assert manifest['id'].split('.')[0] == manifest['publisher'] == 'qiutian'
assert manifest['id'] == 'qiutian.limit-fallback'
for source in (root / 'src').glob('*.js'):
    destination = root / 'dist' / source.name
    destination.parent.mkdir(exist_ok=True)
    shutil.copyfile(source, destination)
    subprocess.run(['node', '--check', str(destination)], check=True)
references = {Path('plugin.json'), Path('NOTICE'), Path(manifest['runtime']['entry']), Path(manifest.get('configPage') or manifest['contributes']['configPage'])}
for tool in manifest['contributes'].get('tools', []):
    references.add(Path(tool['inputSchema']))
    assert json.loads((root / tool['inputSchema']).read_text())['type'] == 'object'
references.update(p.relative_to(root) for p in (root / 'dist').rglob('*') if p.is_file())
page = (root / (manifest.get('configPage') or manifest['contributes']['configPage'])).read_text()
assert '<script src="/__aicode/aicode.js"></script>' in page
assert '作者：秋天' in page
for script in re.findall(r'<script(?:\s[^>]*)?>([\s\S]*?)</script>', page):
    if script.strip():
        subprocess.run(['node', '--check', '-'], input=script, text=True, check=True)
assert len(references) <= 512
for relative in references:
    assert not relative.is_absolute() and '..' not in relative.parts
    source = root / relative
    assert source.is_file() and not source.is_symlink()
    assert source.stat().st_size <= 4 * 1024 * 1024
    assert not any(part in ['state.json', 'handoffs', '.git', 'node_modules', 'tests'] for part in relative.parts)
assert sum((root / p).stat().st_size for p in references) <= 32 * 1024 * 1024
output = root.parent / (manifest['id'] + '_' + manifest['version'] + '.zip')
with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
    for relative in sorted(references):
        data = (root / relative).read_bytes()
        item = zipfile.ZipInfo(relative.as_posix(), date_time=(2026, 12, 1, 0, 0, 0))
        item.create_system = 3
        item.external_attr = (stat.S_IFREG | 0o644) << 16
        item.compress_type = zipfile.ZIP_DEFLATED
        archive.writestr(item, data)
with zipfile.ZipFile(output) as archive:
    assert archive.testzip() is None
    assert len({p.lower() for p in archive.namelist()}) == len(references)
    for relative in references:
        assert archive.read(relative.as_posix()) == (root / relative).read_bytes()
assert output.stat().st_size <= 16 * 1024 * 1024
print(json.dumps({'path': str(output), 'bytes': output.stat().st_size, 'files': len(references), 'sha256': hashlib.sha256(output.read_bytes()).hexdigest(), 'references': 'PASS', 'zip_crc': 'PASS', 'private_data': 'excluded by explicit package inputs'}, ensure_ascii=False, indent=2))
