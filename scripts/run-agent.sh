#!/bin/bash
cd "$(dirname "$0")/../agent" || exit 1

if [ -f ".env" ]; then
  set -a
  source ".env"
  set +a
fi

if [ -f "../.env" ]; then
  set -a
  source "../.env"
  set +a
fi

npx @langchain/langgraph-cli dev --port 8123 --no-browser
