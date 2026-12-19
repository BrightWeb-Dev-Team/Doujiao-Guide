#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
for py in "$PWD/.venv/bin/python" "$HOME/.guide-cv/bin/python" python3; do
  if "$py" -c 'import cv2,numpy;cv2.aruco.ArucoDetector;cv2.findChessboardCornersSB' 2>/dev/null; then
    exec "$py" launch.py "$@"
  fi
done
python3 -m venv "$HOME/.guide-cv" && "$HOME/.guide-cv/bin/python" -m pip install -r requirements.txt && exec "$HOME/.guide-cv/bin/python" launch.py "$@"
