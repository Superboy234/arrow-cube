#!/bin/bash
# 不開 Xcode 專案，直接編譯 iOS 外殼。用法：ios/build.sh <離線版.html> <版本> [sim]
# 預設產出未簽章的 ipa；加 sim 則產出模擬器用的 .app。
set -euo pipefail
HTML=${1:?} VER=${2:?} KIND=${3:-device}
if [ "$KIND" = sim ]; then SDK=iphonesimulator TARGET=$(uname -m)-apple-ios15.0-simulator PLAT=iPhoneSimulator; else KIND=device SDK=iphoneos TARGET=arm64-apple-ios15.0 PLAT=iPhoneOS; fi
APP=ios/build/$KIND/Payload/ArrowCube.app
mkdir -p "$APP"
xcrun -sdk $SDK swiftc -O -parse-as-library -swift-version 5 -target "$TARGET" ios/App.swift -o "$APP/ArrowCube"
cp "$HTML" "$APP/index.html"
sed -e "s/@VER@/$VER/g" -e "s/@PLAT@/$PLAT/g" ios/Info.plist > "$APP/Info.plist"
icon() { sips -s format png -z "$1" "$1" public/icon-512.png --out "$APP/$2.png" >/dev/null; }
icon 120 AppIcon60x60@2x; icon 180 AppIcon60x60@3x; icon 152 AppIcon76x76@2x~ipad; icon 167 AppIcon83.5x83.5@2x~ipad
plutil -lint "$APP/Info.plist"; plutil -convert binary1 "$APP/Info.plist"; printf 'APPL????' > "$APP/PkgInfo"
if [ "$KIND" = device ]; then
  OUT=$PWD/arrow-cube-v$VER-ios-unsigned.ipa; (cd ios/build/device && zip -qrFS "$OUT" Payload); ls -la "$OUT"
else codesign -s - --force "$APP"; fi
