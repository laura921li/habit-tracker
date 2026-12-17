#!/bin/sh
# Publish the app to GitHub Pages: runs unit tests, then force-pushes ONLY the app files
# (no tests/ or scripts/) as a single commit to the gh-pages branch.
set -eu
cd "$(dirname "$0")/.."
npm test >/dev/null
REMOTE=$(git remote get-url origin)
NAME=$(git config user.name); EMAIL=$(git config user.email)
SITE=$(mktemp -d)
cp -r index.html styles.css sw.js manifest.webmanifest js icons "$SITE"/
touch "$SITE/.nojekyll"
cd "$SITE"
git init -q -b gh-pages
git add -A
git -c user.name="$NAME" -c user.email="$EMAIL" commit -q -m "Deploy $(date '+%Y-%m-%d %H:%M')"
git push -q -f "$REMOTE" gh-pages
rm -rf "$SITE"
echo "Deployed. Live in ~1 min."
