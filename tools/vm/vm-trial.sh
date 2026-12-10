# run a gtk4 app in the try agartha vm with a trial stylesheet, without touching the owner's config (2026-12-08).
# from the mac:  cat tools/vm/nautilus/compact.css | vm-ssh.sh 'cat > /tmp/trial.css'
#                cat tools/vm/vm-trial.sh | vm-ssh.sh 'bash -s -- compact nautilus'   (or: base, clean)
# then capture the vm's window from macos (screencapture -l, see HANDOVER) and measure with tools/vm/a11y-tree.py.
#
# how it stays private: the app gets its own XDG_CONFIG_HOME (a copy of ~/.config's gtk-4.0, dconf and fontconfig).
# window buttons: on wayland gtk takes the layout from the settings portal (gnome's button-layout), so the app runs
# with GDK_DEBUG=no-portals, and gtk then reads gtk-decoration-layout from the copy's settings.ini.
set -e
mode=${1:-base}; app=${2:-nautilus}
export NIRI_SOCKET=$(ls /run/user/1000/niri*.sock | head -1)
C=/tmp/agcfg; DEMO=/tmp/agdemo
"$app" -q 2>/dev/null || true; sleep 1
if [ "$mode" = clean ]; then rm -rf "$C" "$DEMO" /tmp/trial.css; exit 0; fi
mkdir -p "$C" "$DEMO/soundings"
for d in gtk-4.0 dconf fontconfig; do [ -d ~/.config/$d ] && rm -rf "$C/$d" && cp -r ~/.config/$d "$C/"; done
( cd "$DEMO" && touch "tide tables.pdf" moorings.csv "harbour plan.png" logbook.md "wreck positions.gpx" )
installed=$(gsettings get org.gnome.desktop.wm.preferences button-layout | tr -d "'")
if [ "$mode" = compact ]; then
  echo "gtk-decoration-layout=:" >> "$C/gtk-4.0/settings.ini"
  cat /tmp/trial.css >> "$C/gtk-4.0/gtk.css"
else
  echo "gtk-decoration-layout=$installed" >> "$C/gtk-4.0/settings.ini"
fi
niri msg action spawn -- env XDG_CONFIG_HOME="$C" GDK_DEBUG=no-portals "$app" --new-window "$DEMO"
sleep 3
