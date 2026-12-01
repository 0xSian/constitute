#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
RELEASE_DIR="$ROOT_DIR/release"
ZIP_PATH="$RELEASE_DIR/constitute-minitool.zip"

mkdir -p "$RELEASE_DIR"

echo "==> Checking JS syntax (ES2017 strict static files)..."
for f in "$DIST_DIR"/assets/js/*.js; do
  node --check "$f"
done

echo "==> Scanning for forbidden container APIs / CSP violations..."
if rg -n "localStorage|sessionStorage|indexedDB|document\.cookie|eval\(|new Function|WebAssembly|type=\"module\"|onclick=|javascript:|https?://|fetch\(|XMLHttpRequest|DeviceMotionEvent|DeviceOrientationEvent|navigator\.clipboard|execCommand\(" "$DIST_DIR"; then
  echo "ERROR: Found forbidden API or CSP pattern in dist/!" >&2
  exit 1
fi

echo "==> Packing dist/ contents into $ZIP_PATH (index.html at zip root)..."
rm -f "$ZIP_PATH"
(cd "$DIST_DIR" && zip -q -r "$ZIP_PATH" . -x '*.DS_Store' '*.map')

echo "==> Verifying zip root entry..."
unzip -l "$ZIP_PATH"

if [ -f "/home/antigravity/.gemini/skills/minitool-zip-builder/scripts/audit_artifact.py" ]; then
  echo "==> Running minitool-zip-builder static audit..."
  python3 /home/antigravity/.gemini/skills/minitool-zip-builder/scripts/audit_artifact.py "$DIST_DIR"
  python3 /home/antigravity/.gemini/skills/minitool-zip-builder/scripts/audit_artifact.py "$ZIP_PATH"
fi

echo "==> Done! Upload-ready archive: $ZIP_PATH"
