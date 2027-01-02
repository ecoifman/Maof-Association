#!/bin/sh
# Stand-in for adb used by the end-to-end check. Logs every invocation.
echo "$*" >> "${FAKEADB_LOG:-/dev/null}"
# Files pushed to a headset are kept in $FAKEADB_STATE/<headset>/.
# FAKEADB_PUSH_DELAY makes every push take that many seconds.
state="${FAKEADB_STATE:-${TMPDIR:-/tmp}/fakeadb-state}/$2"
# The file name inside .../VRControl/<name>' of a shell line.
devfile() { printf '%s' "$1" | sed "s|.*/VRControl/\\([^']*\\)'.*|\\1|"; }
case "$1" in
  start-server) exit 0 ;;
  devices) printf 'List of devices attached\nFAKEUSB1\tdevice\n10.9.9.1:5555\tdevice\n' ;;
  connect)
    if [ "$2" = "10.9.9.3:5555" ]; then sleep 30; fi
    echo "connected to $2" ;;
  -s)
    case "$3" in
      exec-out) cat "$(dirname "$0")/eyes.png" ;;
      tcpip) echo "restarting in TCP mode port: 5555" ;;
      # The tunnel for the player page; real adb prints the port it opened.
      reverse) [ "$4" = "--remove" ] || echo "${4#tcp:}" ;;
      push)
        sleep "${FAKEADB_PUSH_DELAY:-0}"
        mkdir -p "$state" && cp "$4" "$state/$(basename "$5")" || { echo "adb: error: failed to copy '$4' to '$5'"; exit 1; }
        echo "$4: 1 file pushed, 0 skipped. 30.1 MB/s" ;;
      shell)
        case "$4" in
          *"addr show wlan0"*) echo "    inet 10.9.9.2/24 brd 10.9.9.255 scope global wlan0" ;;
          *"dumpsys battery"*)
            echo "  level: 73"; echo "@@"; echo "530.00 9.9"; echo "@@"
            if [ "$2" = "10.9.9.2:5555" ]; then
              echo "  ResumedActivity: ActivityRecord{2 u0 com.oculus.vrshell/.HomeActivity t1}"; echo "@@"; echo "0 sessions listed."
            else
              echo "  ResumedActivity: ActivityRecord{1 u0 com.google.android.apps.youtube.vr.oculus/com.google.android.apps.youtube.vr.activities.YouTubeVrActivity t9}"; echo "@@"
              echo "      package=com.google.android.apps.youtube.vr.oculus"
              echo "      state=PlaybackState {state=3, position=60000, buffered position=0, speed=1.0, updated=455000, actions=1}"
            fi ;;
          *"stat -c '%s/%n'"*)
            for f in "$state"/*; do
              [ -f "$f" ] && echo "$(wc -c < "$f" | tr -d ' ')/./$(basename "$f")"
            done
            echo "@@done" ;;
          *"stat -c %s "*)
            f="$state/$(devfile "$4")"
            if [ -f "$f" ]; then wc -c < "$f" | tr -d ' '; else echo none; fi ;;
          "rm -f "*) rm -f "$state/$(devfile "$4")" ;;
          "[ -f "*) [ -f "$state/$(devfile "$4")" ] || echo "Error: the file is not on this headset - send it first" ;;
          *"pm list packages"*) echo "package:com.beatgames.beatsaber"; echo "package:com.AnotherAxiom.GorillaTag"; echo "package:com.google.android.apps.youtube.vr.oculus" ;;
          *"resolve-activity"*) echo "Starting: Intent { cmp=x/.Main }" ;;
          *"am start"*) echo "Starting: Intent { act=android.intent.action.VIEW }" ;;
        esac ;;
    esac ;;
esac
exit 0
