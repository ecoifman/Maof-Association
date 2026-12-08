#!/bin/sh
# Stand-in for adb used by the end-to-end check. Logs every invocation.
echo "$*" >> "${FAKEADB_LOG:-/dev/null}"
case "$1" in
  start-server) exit 0 ;;
  devices) printf 'List of devices attached\nFAKEUSB1\tdevice\n10.9.9.1:5555\tdevice\n' ;;
  connect)
    if [ "$2" = "10.9.9.3:5555" ]; then sleep 30; fi
    echo "connected to $2" ;;
  -s)
    case "$3" in
      tcpip) echo "restarting in TCP mode port: 5555" ;;
      shell)
        case "$4" in
          *"addr show wlan0"*) echo "    inet 10.9.9.2/24 brd 10.9.9.255 scope global wlan0" ;;
          *"dumpsys battery"*) echo "  level: 73" ;;
          *"am start"*) echo "Starting: Intent { act=android.intent.action.VIEW }" ;;
        esac ;;
    esac ;;
esac
exit 0
