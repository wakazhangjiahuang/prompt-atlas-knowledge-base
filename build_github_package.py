"""Package the independent knowledge/gallery/MCP repository, excluding Site identity."""
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root=Path(__file__).resolve().parent
dest=root/'deliverables/prompt-atlas-github-wakazhangjiahuang.zip'
dest.parent.mkdir(exist_ok=True)
files=['README.md','DEPLOY.md','THIRD_PARTY_NOTICES.md','package.json','package-lock.json','build_github_package.py','.github/workflows/pages.yml']
files += [str(p.relative_to(root)) for folder in ['web','knowledge','mcp','scripts','tests'] for p in (root/folder).rglob('*') if p.is_file() and '__pycache__' not in p.parts and p.suffix!='.pyc']
files += ['assets/examples/manifest.json']
manifest=json.loads((root/'assets/examples/manifest.json').read_text())
files += [a['path'] for a in manifest['assets']]
files += ['docs/'+name for name in ['MCP.md','maintenance.md','asset-gallery-build-prompt.md','github-pages-publishing.md','data-cleaning-report.md','reproducibility.md','verification.md','package-verification.md']]
files += ['research/'+name for name in ['example-coverage.json','mcp-protocol-report.json','mcp-full-data-report.json','package-verification.json']]
assert len(set(files))==len(files)
for name in files:
    assert (root/name).is_file(),name
    assert not name.startswith('.openai/'),name
with ZipFile(dest,'w',ZIP_DEFLATED,compresslevel=9) as archive:
    for name in sorted(files):archive.write(root/name,name)
    archive.writestr('index.html',(root/'dist-static/index.html').read_bytes())
    archive.writestr('.nojekyll','')
    archive.writestr('.gitignore','__pycache__/\n*.pyc\ndist/\ndist-static/\ngpt-prompt-atlas.html\ndeliverables/\n')
print(json.dumps({'archive':str(dest),'bytes':dest.stat().st_size,'files':len(files)+3},ensure_ascii=False))
