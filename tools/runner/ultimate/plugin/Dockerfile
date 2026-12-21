# Builds the Ultimate Skyline plugin without a C compiler or MSVC on Windows:
#   docker build -t fantasy-smash-skyline tools/runner/ultimate/plugin
#   docker run --rm -v <plugin folder>:/plugin fantasy-smash-skyline
FROM rust:1-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends gcc git libssl-dev pkg-config && rm -rf /var/lib/apt/lists/*
RUN cargo install cargo-skyline --locked
RUN cargo skyline update-std
WORKDIR /plugin
CMD ["cargo", "skyline", "build", "--release"]
