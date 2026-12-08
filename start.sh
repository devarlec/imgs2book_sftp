#!/usr/bin/env bash
set -u
cd "$(dirname "$0")" || exit 1

npm start
status=$?

if [ "$status" -ne 0 ]; then
    echo
    read -r -p "Нажмите Enter, чтобы закрыть окно..." _
fi

exit "$status"
