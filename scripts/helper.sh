#!/usr/bin/env bash

set -euo pipefail

cyan=''
bold=''
reset=''
if [[ -t 1 && ${TERM:-dumb} != dumb && -z ${NO_COLOR:-} ]]; then
  cyan='\033[36m'
  bold='\033[1m'
  reset='\033[0m'
fi
readonly cyan bold reset
readonly rule='──────────────────────────────────────────────────────────────'

heading() {
  printf '\n%b%b%s%b\n' "$bold" "$cyan" "$1" "$reset"
}

command_line() {
  printf '  %b%-20s%b %s\n' "$cyan" "$1" "$reset" "$2"
}

heading 'Whisker the Weathercat · quick start'
printf '%s\n' "$rule"
printf '  Run these commands from the repository root.\n'
command_line 'corepack enable' 'Enable Yarn shims once per Node installation.'
command_line 'yarn install' 'Install dependencies.'

heading 'Develop locally'
command_line 'yarn dev' 'Start Vite at http://localhost:5173.'

heading 'Check and build'
command_line 'yarn test' 'Run the unit tests.'
command_line 'yarn typecheck' 'Check TypeScript.'
command_line 'yarn build' 'Type-check and build the site into dist/.'
command_line 'yarn deploy:surge' 'Build and deploy dist/ to whisker-the-weathercat-preview.surge.sh.'
command_line 'yarn preview' 'Serve the site locally after building.'
printf '\n'
