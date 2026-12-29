#!/usr/bin/env bash
# Menyalakan emulator Android di runner Ubuntu GitHub Actions dan menunggu sampai siap. Langkah berikutnya mendapat ADB.
# Bawaannya Android 17; isi ANDROID_API untuk versi lain, misalnya 34.
set -eu
image="system-images;android-${ANDROID_API:-37.0};google_apis;x86_64"
sdk="$ANDROID_HOME/cmdline-tools/latest/bin"
adb="$ANDROID_HOME/platform-tools/adb"

echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules
sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=kvm

yes | "$sdk/sdkmanager" emulator platform-tools "$image" > /dev/null
export ANDROID_AVD_HOME="$RUNNER_TEMP/avd" && mkdir "$ANDROID_AVD_HOME"
echo no | "$sdk/avdmanager" create avd --name uji --package "$image" --device pixel_5
# Bawaannya 10 GB, dan emulator menolak menyala bila sisa disk runner kurang dari itu.
sed -i 's/^disk.dataPartition.size=.*/disk.dataPartition.size=4G/' "$ANDROID_AVD_HOME/uji.avd/config.ini"
nohup "$ANDROID_HOME/emulator/emulator" -avd uji -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect > "$RUNNER_TEMP/emulator.log" 2>&1 &
timeout 300 "$adb" wait-for-device shell 'until [ "$(getprop sys.boot_completed)" = 1 ]; do sleep 2; done' \
  || { df -h /; cat "$RUNNER_TEMP/emulator.log"; exit 1; }
"$adb" shell 'getprop ro.build.version.release; dumpsys webviewupdate | grep "Current WebView package" || true'
echo "ADB=$adb" >> "$GITHUB_ENV"
