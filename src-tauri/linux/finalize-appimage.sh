#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob

bundle_dir=$(realpath "${1:?Pass the Tauri AppImage bundle directory}")
images=("$bundle_dir"/ordina_*.AppImage)
if (( ${#images[@]} != 1 )); then
  echo "Expected one Ordina AppImage in $bundle_dir" >&2
  exit 1
fi

appdir="$bundle_dir/ordina.AppDir"
plugin="$bundle_dir/tools/linuxdeploy-plugin-appimage.AppImage"
icon="$appdir/usr/share/icons/hicolor/512x512/apps/ordina.png"

# Some launchers extract individual root files without following AppDir symlinks.
cp --remove-destination "$appdir/usr/share/applications/ordina.desktop" "$appdir/ordina.desktop"
cp --remove-destination "$icon" "$appdir/ordina.png"
cp --remove-destination "$icon" "$appdir/.DirIcon"

work=$(mktemp -d "$bundle_dir/.appimage.XXXXXX")
trap 'rm -rf -- "$work"' EXIT
output="$work/${images[0]##*/}"
runtime_size=$("${images[0]}" --appimage-offset)
head -c "$runtime_size" "${images[0]}" > "$work/runtime"
APPIMAGE_EXTRACT_AND_RUN=1 LDAI_OUTPUT="$output" LDAI_RUNTIME_FILE="$work/runtime" \
  "$plugin" --appimage-extract-and-run --appdir "$appdir"

# Test the actual archive, not just the staged AppDir.
(
  cd "$work"
  for entry in ordina.desktop ordina.png .DirIcon; do
    "$output" --appimage-extract "$entry"
    test ! -L "squashfs-root/$entry"
    cmp "$appdir/$entry" "squashfs-root/$entry"
  done
)
mv -f -- "$output" "${images[0]}"
