#!/bin/zsh
set -eu
if (( $# )); then
  set -- "${1:A}"
fi
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  for np in "$HOME"/.nvm/versions/node/*/bin/node(Nom); do
    if [[ -x "$np" ]]; then export PATH="${np:h}:$PATH"; break; fi
  done
fi
if ! command -v node >/dev/null || ! command -v ffmpeg >/dev/null || ! command -v ffprobe >/dev/null; then
  echo '回放另需 Node.js 和 FFmpeg（含 ffprobe）。'
  exit 1
fi
for py in "$PWD/../.venv/bin/python" "$HOME/.guide-cv/bin/python" python3; do
  if "$py" -c 'import cv2, PIL, numpy;cv2.aruco.ArucoDetector' 2>/dev/null; then
    if (( ! $# )); then
      folder=$("$py" -c 'from 逐帧复核 import select_folder;print(select_folder())')
      set -- "$folder"
    fi
    "$py" 逐帧复核.py "$@"
    exec "$py" 制作双机回放.py "$@"
  fi
done
echo '回放需在运行环境中安装 Pillow、OpenCV 和 NumPy。请参阅根目录 README.md。'
exit 1
