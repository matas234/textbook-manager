#!/usr/bin/env bash
# Stop hook: exit code 2 sends Claude back to fix what failed.

check_server() {
    [ -f server/Cargo.toml ] || return 0
    cargo clippy --workspace --all-targets -- -D warnings
}

check_web() {
    [ -f web/package.json ] || return 0
    npm --prefix web run --if-present check && npm --prefix web run --if-present lint
}

cd "$CLAUDE_PROJECT_DIR" || exit 2
{ check_server && check_web; } 1>&2 || exit 2
