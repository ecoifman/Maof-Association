package main

import (
	"reflect"
	"testing"
)

func TestParseDevices(t *testing.T) {
	out := "* daemon not running; starting now at tcp:5037\n* daemon started successfully\nList of devices attached\n2G0YC1ZF8B0123\tdevice\n192.168.1.31:5555\tdevice\n2G0YC1ZF8B0999\tunauthorized\r\n192.168.1.32:5555\toffline\n\n"
	want := []AdbDevice{
		{Serial: "2G0YC1ZF8B0123", State: "device", USB: true},
		{Serial: "192.168.1.31:5555", State: "device", USB: false},
		{Serial: "2G0YC1ZF8B0999", State: "unauthorized", USB: true},
		{Serial: "192.168.1.32:5555", State: "offline", USB: false},
	}
	if got := ParseDevices(out); !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v\nwant %+v", got, want)
	}
}

func TestParseWlanIP(t *testing.T) {
	out := "34: wlan0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc mq state UP group default qlen 3000\n    inet 192.168.1.31/24 brd 192.168.1.255 scope global wlan0\n       valid_lft forever preferred_lft forever\n"
	ip, err := ParseWlanIP(out)
	if err != nil || ip != "192.168.1.31" {
		t.Errorf("got %q, %v", ip, err)
	}
	if _, err := ParseWlanIP(""); err == nil {
		t.Error("want error when no address")
	}
	if _, err := ParseWlanIP("    inet 999.1.1.1/24 wlan0"); err == nil {
		t.Error("want error for invalid address")
	}
}

func TestParseBattery(t *testing.T) {
	out := "Current Battery Service state:\n  AC powered: false\n  level: 87\n  scale: 100\n"
	n, err := ParseBattery(out)
	if err != nil || n != 87 {
		t.Errorf("got %d, %v", n, err)
	}
	if _, err := ParseBattery("nothing"); err == nil {
		t.Error("want error when no level")
	}
}
