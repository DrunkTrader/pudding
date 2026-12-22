// Compiles and runs src/rattle/text.rs with plain rustc. This checks the LOGIC of the Rattle port.
// It does not build with Rattle or check any proofs (Rattle needs x86-64 Linux; see src/rattle/README.md).
const { spawnSync } = require('node:child_process'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const src = path.join(__dirname, '..', 'src', 'rattle', 'text.rs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pudding-rattle-'));
const exe = path.join(dir, process.platform === 'win32' ? 'text.exe' : 'text');
let r = spawnSync('rustc', ['--edition', '2021', '--test', src, '-o', exe], { stdio: 'inherit' });
if (r.error) { console.error('rustc not found. Install Rust from https://rustup.rs to run this check.'); process.exit(2); }
if (r.status === 0) r = spawnSync(exe, [], { stdio: 'inherit' });
fs.rmSync(dir, { recursive: true, force: true });
process.exit(r.status === null ? 1 : r.status);
