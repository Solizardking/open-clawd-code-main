#!/usr/bin/env sh
set -eu

# Fly mounts the persistent volume after image build, so enforce ownership at
# container start before dropping privileges to the application user.
mkdir -p /data
chown -R zkrouter:zkrouter /data

exec gosu zkrouter "$@"
