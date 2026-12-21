"""Build the portable release from an explicit list of public files."""
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
dist = root / '.build' / 'dist'
dist.mkdir(exist_ok=True, parents=True)
version = 'v24.24.0'
name = f'node-{version}-win-x64'
archive = dist / (name + '.zip')
if not archive.exists():
    with urlopen(f'https://nodejs.org/dist/{version}/{name}.zip', timeout=90) as response:
        archive.write_bytes(response.read())
# Official nodejs.org/dist/v24.24.0/SHASUMS256.txt
if sha256(archive.read_bytes()).hexdigest() != '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc':
    raise SystemExit('Unexpected Node.js archive checksum. Remove the cached archive and retry.')

output = dist / 'Inpaint-Windows-x64.zip'
files = ['Start Inpaint.cmd', 'Check providers.cmd', 'scripts/run-node.cmd', 'scripts/check-providers.mjs', 'README.md', 'README.zh-CN.md', 'web/language.js', 'web/tour.js', 'web/presets.js', 'server.mjs', 'network.mjs', 'clients.mjs',
         'codex.mjs', 'antigravity.mjs', 'images.mjs', 'web/app.js', 'web/index.html',
         'web/style.css', 'web/pixels.js']
with ZipFile(output, 'w', compression=ZIP_DEFLATED) as package, ZipFile(archive) as runtime:
    for path in files:
        data = (root / path).read_bytes()
        if path.endswith('.cmd'):
            data = data.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
        package.writestr('Inpaint/' + path, data)
    for file in ('node.exe', 'LICENSE'):
        package.writestr('Inpaint/runtime/' + file, runtime.read(name + '/' + file))
print(output, sha256(output.read_bytes()).hexdigest())
