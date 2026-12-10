#!/usr/bin/env bash
# Start an on-demand NSUT World game with a temporary Cloudflare link.
set -euo pipefail

game_revision=a5d8ab7dff056fbcebb4107b96a5f61d9b3da665
node_version=24.22.3
system=$(uname -s)
case "$(uname -m)" in
  arm64|aarch64) arch=arm64; cloudflare_arch=arm64 ;;
  x86_64) arch=x64; cloudflare_arch=amd64 ;;
  *) printf 'This launcher needs an Apple Silicon or Intel Mac.\n' >&2; exit 1 ;;
esac

if [[ "$system" == Darwin ]]; then
  cache="$HOME/Library/Caches/NSUT World"
else
  cache="${XDG_CACHE_HOME:-$HOME/.cache}/nsut-world"
fi
mkdir -p "$cache/bin"
scratch=$(mktemp -d "$cache/setup.XXXXXX")
game_pid=
tunnel_pid=
awake_pid=
cleanup() {
  for pid in "$tunnel_pid" "$game_pid" "$awake_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; fi
  done
  rm -rf "$scratch"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

download() {
  curl -fLsS --retry 2 --connect-timeout 15 --max-time 180 "$1" -o "$2"
}

if ! command -v node >/dev/null || ! command -v npm >/dev/null ||
  ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 24 ? 1 : 0)'; then
  if [[ "$system" == Darwin ]]; then node_platform=darwin; else node_platform=linux; fi
  archive="node-v$node_version-$node_platform-$arch"
  if [[ ! -x "$cache/$archive/bin/node" ]]; then
    printf 'Downloading Node.js for NSUT World…\n'
    node_base="https://nodejs.org/dist/v$node_version"
    download "$node_base/$archive.tar.gz" "$scratch/$archive.tar.gz"
    download "$node_base/SHASUMS256.txt" "$scratch/SHASUMS256.txt"
    (
      cd "$scratch"
      awk -v file="$archive.tar.gz" '$2 == file {print; found = 1} END {if (!found) exit 1}' SHASUMS256.txt |
        shasum -a 256 -c -
      tar -xzf "$archive.tar.gz"
    )
    mv "$scratch/$archive" "$cache/$archive"
  fi
  export PATH="$cache/$archive/bin:$PATH"
fi

if ! command -v cloudflared >/dev/null; then
  export PATH="$cache/bin:$PATH"
  if ! command -v cloudflared >/dev/null; then
    printf 'Downloading Cloudflare Tunnel…\n'
    release=https://github.com/cloudflare/cloudflared/releases/latest/download
    if [[ "$system" == Darwin ]]; then
      if download "$release/cloudflared-darwin-$cloudflare_arch.tgz" "$scratch/cloudflared.tgz"; then
        tar -xzf "$scratch/cloudflared.tgz" -C "$scratch" cloudflared
      elif command -v brew >/dev/null; then
        brew install cloudflared
      else
        printf 'The tunnel download failed. Run this launcher again in a moment.\n' >&2
        exit 1
      fi
    else
      download "$release/cloudflared-linux-$cloudflare_arch" "$scratch/cloudflared"
    fi
    if [[ -f "$scratch/cloudflared" ]]; then
      install -m 755 "$scratch/cloudflared" "$cache/bin/cloudflared"
    fi
  fi
fi

game="$cache/game-$game_revision"
if [[ ! -f "$game/client/dist/index.html" ]]; then
  printf 'Preparing the optimized NSUT World build…\n'
  download "https://codeload.github.com/URJITGUPTA/nsut-world/tar.gz/$game_revision" "$scratch/game.tgz"
  mkdir "$scratch/game"
  tar -xzf "$scratch/game.tgz" -C "$scratch/game" --strip-components=1
  (
    cd "$scratch/game"
    npm ci --include=dev --no-audit --no-fund --cache "$cache/npm"
    npm run build
  )
  mv "$scratch/game" "$game"
fi

cd "$game"
port=$(node -e 'const server = require("node:net").createServer(); server.listen(0, "127.0.0.1", () => { const {port} = server.address(); server.close(() => console.log(port)); });')
local_url="http://127.0.0.1:$port"
NODE_ENV=production NSUT_LISTEN_HOST=127.0.0.1 PORT="$port" node --import tsx server/src/index.ts > "$scratch/game.log" 2>&1 &
game_pid=$!
game_ready=false
for ((attempt=0; attempt<20; attempt++)); do
  if curl -fsS --max-time 3 "$local_url/api/health" >/dev/null 2>&1; then game_ready=true; break; fi
  if ! kill -0 "$game_pid" 2>/dev/null; then break; fi
  sleep 1
done
if [[ "$game_ready" != true ]]; then
  cat "$scratch/game.log" >&2
  printf 'NSUT World could not start.\n' >&2
  exit 1
fi

if command -v caffeinate >/dev/null; then
  caffeinate -i -w "$$" &
  awake_pid=$!
fi

printf 'Getting a link for your friends…\n'
cloudflared tunnel --no-autoupdate --protocol http2 --url "$local_url" > "$scratch/tunnel.log" 2>&1 &
tunnel_pid=$!
for ((attempt=0; attempt<45; attempt++)); do
  if ! kill -0 "$game_pid" 2>/dev/null || ! kill -0 "$tunnel_pid" 2>/dev/null; then break; fi
  url=$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$scratch/tunnel.log" | head -n 1 || true)
  if [[ -n "$url" ]] && curl -fsS --max-time 4 "$url/api/health" >/dev/null 2>&1; then
    printf '\nNSUT World is ready. Open this link and share it with your friends:\n\n%s\n\n' "$url"
    printf 'Keep this Terminal window open while you play. Press Control+C here to end the session.\n'
    wait "$tunnel_pid"
    exit
  fi
  sleep 1
done

tail -n 20 "$scratch/tunnel.log" >&2
printf 'The game started, but Cloudflare could not provide a working public link. Run the launcher again to retry.\n' >&2
exit 1
