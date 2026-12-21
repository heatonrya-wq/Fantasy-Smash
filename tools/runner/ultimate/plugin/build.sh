#!/bin/sh
# Builds libfantasy_smash.nro in Docker (no MSVC or C compiler needed on Windows). First time only:
#   docker build -t fantasy-smash-skyline-base tools/runner/ultimate/plugin   (stop it after "cargo install cargo-skyline"
#   if the update-std layer fails to save), then once:
#   docker run --rm -v skyline-std:/usr/local/cargo/skyline fantasy-smash-skyline-base cargo skyline update-std
# The Switch std lives in the skyline-std volume; each build only links it as the "skyline-v3" toolchain.
cd "$(dirname "$0")"
MSYS_NO_PATHCONV=1 docker run --rm -v skyline-std:/usr/local/cargo/skyline -v skyline-git:/usr/local/cargo/git \
  -v skyline-reg:/usr/local/cargo/registry -v "$(pwd):/plugin" -w /plugin fantasy-smash-skyline-base \
  sh -c "rustup toolchain link skyline-v3 /usr/local/cargo/skyline/toolchain/skyline && cargo skyline build --release 2>&1 | grep -E 'error|warning: unused|Finished|-->' | head -40"
