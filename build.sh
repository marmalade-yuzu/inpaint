#!/bin/bash
set -eu
cd "$(dirname "$0")"
bundle=".build/Inpaint.app"
mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources/web" .build/App.iconset
swiftc Launcher.swift -o "$bundle/Contents/MacOS/Inpaint"
swift Icon.swift
iconutil -c icns .build/App.iconset -o "$bundle/Contents/Resources/App.icns"
cp provider-paths.mjs clients.mjs codex.mjs antigravity.mjs grok.mjs images.mjs jobs.mjs webpush.mjs notify.mjs server.mjs network.mjs "$bundle/Contents/Resources/"
cp web/* "$bundle/Contents/Resources/web/"
cat > "$bundle/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Inpaint</string>
<key>CFBundleExecutable</key><string>Inpaint</string>
<key>CFBundleIdentifier</key><string>local.inpaint.web</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleIconFile</key><string>App</string>
</dict></plist>
PLIST
codesign --force --sign - "$bundle"
codesign --verify --deep --strict "$bundle"
