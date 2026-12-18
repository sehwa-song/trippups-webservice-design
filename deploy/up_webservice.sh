#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
# A separate directory alone does not isolate a Compose project or its images.
python3 deploy/check_env.py --profile webservice
export TRIPPUPS_PROFILE=webservice
exec bash deploy/up.sh
