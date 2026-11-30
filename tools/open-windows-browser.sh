#!/bin/sh
set +x
[ "$#" -eq 1 ] || exit 1
case "$1" in
  https://*) exec rundll32.exe url.dll,FileProtocolHandler "$1" >/dev/null 2>&1 ;;
  *) exit 1 ;;
esac
