#!/usr/bin/env bash
set -eu
skill="$(cd "$(dirname "$0")/../../skills/shared-artifact-dashboard" && pwd)"
cp "$skill/assets/board.config.example.json" board.config.json
cp -r "$skill/assets/src" src
