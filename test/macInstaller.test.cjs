/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "/bin/bash";
const installer = fs.readFileSync(path.join(__dirname, "../Install Sonata.command"), "utf8");
const unix = value => value.replaceAll("\\", "/").replace(/^([A-Za-z]):/, (_, drive) => "/" + drive.toLowerCase());
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
const pin = "33bc116426c64deefed72f690524aeabb260ba27";

function simulate(t, { existing = false, input = "y\n", dirty = false, failBuild = false, oldNode = false, arch = "arm64", platform = "Darwin" } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sonata-mac-"));
    t.after(() => {
        assert.equal(path.dirname(fs.realpathSync(dir)), fs.realpathSync(os.tmpdir()));
        assert(path.basename(dir).startsWith("sonata-mac-"));
        fs.rmSync(dir, { recursive: true, force: true });
    });
    const home = path.join(dir, "test user & spaces"), bin = path.join(dir, "bin"), root = path.join(home, "Equicord"), target = path.join(root, "src/userplugins/sonata"), log = path.join(dir, "calls.log");
    fs.mkdirSync(bin, { recursive: true }); fs.mkdirSync(home, { recursive: true });
    const write = (file, body) => fs.writeFileSync(file, "#!/bin/bash\nset -eu\n" + body + "\n", { mode: 0o755 });
    write(path.join(bin, "uname"), `if [[ "$1" == -m ]]; then echo ${arch}; else echo ${platform}; fi`);
    write(path.join(bin, "node"), `if [[ "$1" == --version ]]; then echo v24.0.0; elif [[ "$2" == *packageManager* ]]; then [[ -f "$3" ]]; echo 12.8.1; else echo ${oldNode ? "false" : "true"}; fi`);
    write(path.join(bin, "git"), `printf 'git %s\\n' "$*" >> "$MOCK_LOG"
if [[ "$1" == --version ]]; then echo git; exit 0; fi
if [[ "$1" == clone ]]; then
  if [[ "$2" == *Equicord/Equicord ]]; then
    mkdir -p "$3/.git" "$3/scripts"
    printf '{}' > "$3/package.json"
    touch "$3/scripts/runInstaller.mjs"
  else
    mkdir -p "$3/.git" "$3/features"
    touch "$3/index.tsx" "$3/equicord-fixes.patch"
    printf '${pin}\\n' > "$3/equicord-version.txt"
  fi
  exit 0
fi
shift 2
case "$1" in rev-parse) echo ${pin} ;; status) ${dirty ? "echo ' M index.tsx'" : ":"} ;; esac`);
    write(path.join(bin, "npm"), `printf 'npm %s\\n' "$*" >> "$MOCK_LOG"
while [[ "$1" != --prefix ]]; do shift; done
prefix="$2"
mkdir -p "$prefix/bin"
cat > "$prefix/bin/pnpm" <<'PNPM'
#!/bin/bash
set -eu
if [[ "$1" == --version ]]; then echo 12.8.1; exit 0; fi
printf 'pnpm %s\\n' "$*" >> "$MOCK_LOG"
if [[ "$1" == build && "$MOCK_FAIL_BUILD" == 1 ]]; then exit 7; fi
PNPM
chmod +x "$prefix/bin/pnpm"`);
    write(path.join(bin, "curl"), `printf 'curl %s\\n' "$*" >> "$MOCK_LOG"
url=''; output=''
while [[ "$#" -gt 0 ]]; do
  if [[ "$1" == -o ]]; then output="$2"; shift 2; else [[ "$1" != https:* ]] || url="$1"; shift; fi
done
case "$url" in
  */index.tab) printf 'version\\tdate\\tfiles\\tnpm\\tv8\\tuv\\tzlib\\topenssl\\tmodules\\tlts\\tsecurity\\nv24.12.0\\tdate\\tfiles\\tnpm\\tv8\\tuv\\tzlib\\topenssl\\tmodules\\tKrypton\\t-\\n' > "$output" ;;
  */SHASUMS256.txt) printf 'wrongchecksum  node-v24.12.0-darwin-${arch === "x86_64" ? "x64" : "arm64"}.tar.gz\\n' > "$output" ;;
  *) printf 'bad archive' > "$output" ;;
esac`);
    write(path.join(bin, "shasum"), `echo 'checksum rejected' >> "$MOCK_LOG"; exit 1`);
    write(path.join(bin, "tar"), `echo 'tar extraction' >> "$MOCK_LOG"; exit 1`);
    if (existing) {
        fs.mkdirSync(path.join(root, ".git"), { recursive: true });
        fs.mkdirSync(path.join(root, "scripts"), { recursive: true });
        fs.mkdirSync(path.join(target, ".git"), { recursive: true });
        fs.writeFileSync(path.join(root, "scripts/runInstaller.mjs"), "");
        fs.writeFileSync(path.join(root, "package.json"), "{}");
        fs.writeFileSync(path.join(target, "index.tsx"), "");
        fs.writeFileSync(path.join(target, "equicord-version.txt"), pin + "\n");
        fs.writeFileSync(path.join(target, "equicord-fixes.patch"), "");
    }
    const script = path.join(dir, "Install Sonata.command");
    fs.writeFileSync(script, installer.replace('export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"', 'export PATH="$PATH"'));
    const command = `export HOME=${quote(unix(home))}; export PATH=${quote(unix(bin))}:/usr/bin:/bin; export TMPDIR=${quote(unix(dir))}; export MOCK_LOG=${quote(unix(log))}; export MOCK_FAIL_BUILD=${failBuild ? 1 : 0}; exec /bin/bash ${quote(unix(script))}`;
    const result = spawnSync(bash, ["--noprofile", "--norc", "-c", command], { input, encoding: "utf8", timeout: 15000, windowsHide: true });
    return { result, output: result.stdout + result.stderr, calls: fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "", target };
}

test("Mac installer has valid Bash syntax and LF line endings", () => {
    assert(!installer.includes("\r"));
    const result = spawnSync(bash, ["-n"], { input: installer, encoding: "utf8", windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
});

test("Fresh Mac setup installs into paths with spaces, builds and injects", t => {
    const f = simulate(t);
    assert.equal(f.result.status, 0, f.output);
    assert.match(f.calls, /git clone https:\/\/github.com\/Equicord\/Equicord/);
    assert.match(f.calls, /pnpm@12\.8\.1/);
    assert.match(f.calls, /pnpm build\npnpm inject/);
    assert(fs.existsSync(path.join(f.target, "index.tsx")));
});

for (const [mode, update] of [["u", true], ["r", false]]) test(`Mac ${mode === "u" ? "update" : "repair"} keeps the correct source`, t => {
    const f = simulate(t, { existing: true, input: mode + "\n" });
    assert.equal(f.result.status, 0, f.output);
    assert.equal(f.calls.includes("pull --ff-only"), update);
    assert.match(f.calls, /pnpm build\npnpm inject/);
});

test("Mac updater stops before overwriting local changes", t => {
    const f = simulate(t, { existing: true, dirty: true, input: "u\n" });
    assert.notEqual(f.result.status, 0);
    assert.match(f.output, /local changes/);
    assert(!f.calls.includes("pull --ff-only"));
    assert(!f.calls.includes("pnpm build"));
});

test("A failed Mac build never injects Discord", t => {
    const f = simulate(t, { failBuild: true });
    assert.notEqual(f.result.status, 0);
    assert(!f.calls.includes("pnpm inject"));
});

test("Mac disconnect keeps the source files and skips build", t => {
    const f = simulate(t, { existing: true, input: "d\n" });
    assert.equal(f.result.status, 0, f.output);
    assert.match(f.calls, /pnpm uninject/);
    assert(!f.calls.includes("pnpm build"));
    assert(fs.existsSync(path.join(f.target, "index.tsx")));
});

for (const arch of ["arm64", "x86_64"]) test(`Mac ${arch} Node download is verified before extraction`, t => {
    const f = simulate(t, { oldNode: true, arch });
    assert.notEqual(f.result.status, 0);
    assert.match(f.calls, new RegExp(`node-v24\\.12\\.0-darwin-${arch === "arm64" ? "arm64" : "x64"}\\.tar\\.gz`));
    assert.match(f.calls, /checksum rejected/);
    assert(!f.calls.includes("tar extraction"));
    assert(!f.calls.includes("pnpm build"));
});

test("Mac installer rejects other operating systems before setup", t => {
    const f = simulate(t, { platform: "Linux" });
    assert.notEqual(f.result.status, 0);
    assert.equal(f.calls, "");
});
