#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: ./release.sh <version>   (example: ./release.sh 0.1.1)"
  exit 1
fi

VER="${1#v}"
TAG="v${VER}"

cd "$(dirname "$0")"

if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "Working tree has uncommitted changes. Commit or stash them before running ./release.sh."
  exit 1
fi

echo "Bumping StackMail version to ${VER} (${TAG})..."
python3 - "$VER" <<'EOF'
import json, re, sys

ver = sys.argv[1]

for path in ("package.json", "src-tauri/tauri.conf.json"):
    with open(path) as f:
        data = json.load(f)
    data["version"] = ver
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
        f.write("\n")

with open("src-tauri/Cargo.toml") as f:
    cargo = f.read()
cargo = re.sub(r'(?m)^version\s*=\s*"[^"]+"', f'version = "{ver}"', cargo, count=1)
with open("src-tauri/Cargo.toml", "w") as f:
    f.write(cargo)
EOF

npm run build
(cd src-tauri && cargo test --lib)

git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "Release ${TAG}"
git tag "${TAG}"
git push origin main "${TAG}"

echo ""
echo "Triggered cross-platform release build for ${TAG} (Windows + Intel Mac + Apple Silicon Mac + Linux)."
echo "Track build: https://github.com/drumpat01/stackmail/actions"
echo "Releases:    https://github.com/drumpat01/stackmail/releases"
