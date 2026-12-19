#!/bin/zsh
cd "${0:A:h}/六站定位" || exit 1
exec ./启动定位.command "$@"
