#!/bin/sh
# turns macos's three- and four-finger swipe gestures off while the host is armed, and back on as they were.
#   gestures.sh off      save the current values (once), then turn the swipes off and restart the dock
#   gestures.sh on       restore the saved values (or macos's defaults if nothing was saved), restart the dock
#   gestures.sh status   print the current values
# the saved values live in ~/Library/Application Support/agartha-host/gestures.saved, so a crash doesn't lose them.
# the keys are the trackpad's (com.apple.AppleMultitouchTrackpad) and the dock's app expose: this changes the whole account.
set -e
DIR="$HOME/Library/Application Support/agartha-host"
SAVED="$DIR/gestures.saved"
TRACKPAD=com.apple.AppleMultitouchTrackpad
KEYS="TrackpadThreeFingerHorizSwipeGesture TrackpadThreeFingerVertSwipeGesture TrackpadFourFingerHorizSwipeGesture TrackpadFourFingerVertSwipeGesture"
DEFAULT=2 # macos's default for all four: on

read_value() { defaults read "$TRACKPAD" "$1" 2>/dev/null || echo absent; }

case "$1" in
  off)
    mkdir -p "$DIR"
    if [ ! -f "$SAVED" ]; then
      : > "$SAVED"
      for k in $KEYS; do echo "$k $(read_value $k)" >> "$SAVED"; done
    fi
    for k in $KEYS; do defaults write "$TRACKPAD" "$k" -int 0; done
    killall Dock 2>/dev/null || true
    echo "gestures off (saved to $SAVED)"
    ;;
  on)
    if [ -f "$SAVED" ]; then
      while read -r k v; do
        if [ "$v" = absent ]; then defaults delete "$TRACKPAD" "$k" 2>/dev/null || true
        else defaults write "$TRACKPAD" "$k" -int "$v"; fi
      done < "$SAVED"
      rm -f "$SAVED"
    else
      for k in $KEYS; do defaults write "$TRACKPAD" "$k" -int $DEFAULT; done
    fi
    killall Dock 2>/dev/null || true
    echo "gestures on"
    ;;
  status)
    for k in $KEYS; do echo "$k = $(read_value $k)"; done
    [ -f "$SAVED" ] && echo "saved (host has them off): $SAVED" || echo "nothing saved"
    ;;
  *) echo "usage: $0 off|on|status" >&2; exit 2 ;;
esac
