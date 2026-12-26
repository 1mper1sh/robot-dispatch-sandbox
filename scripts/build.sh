#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
moon build --target js --release
mkdir -p web
cp _build/js/release/build/bridge/bridge.js web/engine.js
