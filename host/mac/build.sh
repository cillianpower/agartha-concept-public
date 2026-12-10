#!/bin/sh
# builds build/Agartha Host.app: a plain swiftc build in an app bundle (WebKit and the permissions want a bundle).
#
#   host/mac/build.sh
#   open -n "host/mac/build/Agartha Host.app" --args --armed     # run it; logs go to the unified log, see docs/mac-window.md
#
# ad-hoc signed. macos ties the input permissions to the signature, so each rebuild may ask for them again.
set -e
cd "$(dirname "$0")"
APP="build/Agartha Host.app"
rm -rf build
mkdir -p "$APP/Contents/MacOS"
swiftc -O -swift-version 5 main.swift -o "$APP/Contents/MacOS/agartha-host" -framework Cocoa -framework WebKit
cp Info.plist "$APP/Contents/Info.plist"
mkdir -p "$APP/Contents/Resources"
cp gestures.sh "$APP/Contents/Resources/gestures.sh"
codesign --force --sign - "$APP"
echo "built host/mac/$APP"
