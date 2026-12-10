#!/bin/bash
# Vencord, a Discord client mod
# Copyright (c) 2026 Vendicated and contributors
# SPDX-License-Identifier: GPL-3.0-or-later

set -euo pipefail

finish() {
    result=$?
    trap - EXIT
    if [[ -n "${work:-}" ]]; then rm -rf -- "$work"; fi
    if [[ "$result" -ne 0 ]]; then printf '\nSetup stopped. Check the message above, then run this file again.\n'; fi
    if [[ -t 0 ]]; then read -r -p 'Press Return to close this window. ' answer || true; fi
    exit "$result"
}
trap finish EXIT

main() {
if [[ "$(uname -s)" != Darwin ]]; then
    printf 'This installer is for macOS. On Windows, use Install Sonata.bat.\n'
    exit 1
fi
chmod +x "$0"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
tools="$HOME/Library/Application Support/Sonata/tools"
export PATH="$tools/node/bin:$tools/pnpm/bin:$PATH"
eq="$HOME/Equicord"
for candidate in "$HOME/Documents/Equicord" "$HOME/Equicord"; do
    if [[ -f "$candidate/scripts/runInstaller.mjs" ]]; then eq="$candidate"; break; fi
done
source_dir="$(cd -- "$(dirname -- "$0")" && pwd -P)"
if [[ -f "$source_dir/../../../scripts/runInstaller.mjs" ]]; then eq="$(cd "$source_dir/../../.." && pwd -P)"; fi
target="$eq/src/userplugins/sonata"
mode=i
printf '\nSonata for Mac\n\n'
if [[ -f "$target/index.tsx" ]]; then
    read -r -p '[U] Update  [R] Repair  [D] Disconnect Equicord  [Q] Quit: ' mode
    case "$mode" in u|U|'') mode=u ;; r|R) mode=r ;; d|D) mode=d ;; *) exit 0 ;; esac
else
    read -r -p 'Install Sonata and Equicord? [y/N] ' answer
    case "$answer" in y|Y) ;; *) exit 0 ;; esac
fi

if ! git --version >/dev/null 2>&1; then
    xcode-select --install || true
    printf '\nFinish installing Apple Command Line Tools, then run this file again.\n'
    exit 1
fi

if [[ "$mode" != d ]]; then
    if [[ ! -f "$eq/package.json" ]]; then
        git clone https://github.com/Equicord/Equicord "$eq"
        touch "$eq/.git/sonata-installed"
    fi
    mkdir -p "$eq/src/userplugins"
    if [[ "$source_dir" != "$target" && -f "$source_dir/index.tsx" && -d "$source_dir/features" ]]; then
        rsync -a --exclude=.git --exclude=node_modules --exclude=bot --exclude=service --exclude=aiqen-portfolio "$source_dir/" "$target/"
    elif [[ ! -f "$target/index.tsx" ]]; then
        git clone https://github.com/hurtpk/sonata "$target"
    elif [[ "$mode" == u && -d "$target/.git" ]]; then
        if [[ -n "$(git -C "$target" status --porcelain --untracked-files=no)" ]]; then
            printf 'Sonata has local changes. Save or commit them before updating. Repair keeps your current copy.\n'
            exit 1
        fi
        git -C "$target" pull --ff-only
    fi
    pin="$(awk '!/^#/ && NF {print $1; exit}' "$target/equicord-version.txt")"
    if [[ ! "$pin" =~ ^[a-f0-9]{40}$ ]]; then printf 'The Equicord version pin is invalid.\n'; exit 1; fi
    if [[ "$(git -C "$eq" rev-parse HEAD)" != "$pin" ]]; then
        if [[ ! -f "$eq/.git/sonata-installed" ]]; then
            read -r -p 'Switch Equicord to the version Sonata supports? [y/N] ' answer
            case "$answer" in y|Y) ;; *) exit 0 ;; esac
        fi
        if [[ -n "$(git -C "$eq" status --porcelain --untracked-files=no)" ]]; then
            read -r -p 'Save Equicord changes in git stash before switching? [y/N] ' answer
            case "$answer" in y|Y) git -C "$eq" stash push -m 'Sonata: changes saved before switching versions' ;; *) exit 0 ;; esac
        fi
        git -C "$eq" cat-file -e "$pin^{commit}" 2>/dev/null || git -C "$eq" fetch origin
        git -C "$eq" checkout -B sonata "$pin"
    fi
    patch="$target/equicord-fixes.patch"
    if [[ -f "$patch" ]] && ! git -C "$eq" apply --reverse --check "$patch" 2>/dev/null; then
        saved="$eq/.git/sonata-fixes.patch"
        reversed=0
        if [[ -f "$saved" ]] && git -C "$eq" apply --reverse --check "$saved" 2>/dev/null; then
            git -C "$eq" apply --reverse "$saved"
            reversed=1
        fi
        if ! git -C "$eq" apply --check "$patch"; then
            if [[ "$reversed" == 1 ]]; then git -C "$eq" apply "$saved"; fi
            printf 'The compatibility fixes conflict with local changes. Save those changes and try again.\n'
            exit 1
        fi
        git -C "$eq" apply --whitespace=nowarn "$patch"
    fi
    if [[ -f "$patch" && -d "$eq/.git" ]]; then cp "$patch" "$eq/.git/sonata-fixes.patch"; fi
fi

if ! command -v node >/dev/null || [[ "$(node -p 'Number(process.versions.node.split(".")[0]) >= 22')" != true ]]; then
    printf '\nPreparing Node.js 24 for Sonata.\n'
    case "$(uname -m)" in arm64) arch=arm64 ;; x86_64) arch=x64 ;; *) printf 'This Mac architecture is unsupported.\n'; exit 1 ;; esac
    work="$(mktemp -d "${TMPDIR:-/tmp}/sonata-install.XXXXXX")"
    curl -fsSL --retry 2 https://nodejs.org/dist/index.tab -o "$work/index.tab"
    version="$(awk -F '\t' '$1 ~ /^v24\./ && $10 != "-" {print $1; exit}' "$work/index.tab")"
    if [[ ! "$version" =~ ^v24\.[0-9]+\.[0-9]+$ ]]; then printf 'Could not find a supported Node.js release.\n'; exit 1; fi
    archive="node-$version-darwin-$arch.tar.gz"
    curl -fsSL --retry 2 "https://nodejs.org/dist/$version/$archive" -o "$work/$archive"
    curl -fsSL --retry 2 "https://nodejs.org/dist/$version/SHASUMS256.txt" -o "$work/SHASUMS256.txt"
    awk -v file="$archive" '$2 == file {print}' "$work/SHASUMS256.txt" > "$work/checksum.txt"
    if [[ ! -s "$work/checksum.txt" ]]; then printf 'The Node.js download has no matching checksum.\n'; exit 1; fi
    (cd "$work" && shasum -a 256 -c checksum.txt)
    mkdir -p "$tools/node"
    tar -xzf "$work/$archive" --strip-components=1 -C "$tools/node"
fi
node --version
required="$(node -p '(require(process.argv[1]).packageManager || "").match(/^pnpm@([0-9]+\.[0-9]+\.[0-9]+)(?:\+.*)?$/)?.[1] || ""' "$eq/package.json")"
if [[ ! "$required" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then printf 'Could not read the required pnpm version.\n'; exit 1; fi
if [[ ! -x "$tools/pnpm/bin/pnpm" ]] || [[ "$("$tools/pnpm/bin/pnpm" --version)" != "$required" ]]; then
    npm install --global --prefix "$tools/pnpm" "pnpm@$required" --no-audit --no-fund
fi
cd "$eq"
if [[ "$mode" == d ]]; then
    pnpm uninject
    printf '\nEquicord is disconnected. Quit Discord with Cmd+Q and open it again. Your files are still here.\n'
    exit 0
fi
pnpm install --no-frozen-lockfile --fix-lockfile
pnpm install --dir "$target" --ignore-workspace --lockfile=false --prod --no-optional --fix-lockfile
pnpm build
printf '\nChoose your Discord installation in the next screen.\n'
pnpm inject
printf '\nSonata is installed. Quit Discord with Cmd+Q and open it again.\nRun this file again to update or repair Sonata.\n'
if command -v brew >/dev/null 2>&1; then
    read -r -p 'Install yt-dlp and FFmpeg for Media Downloader? [y/N] ' answer
    case "$answer" in y|Y) brew install yt-dlp ffmpeg ;; esac
else
    printf 'Media Downloader optionally uses yt-dlp and FFmpeg, which you can install with Homebrew.\n'
fi
}

main "$@"; exit
