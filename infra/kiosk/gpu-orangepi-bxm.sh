#!/usr/bin/env bash
# Turns on the GPU (PowerVR B-Series BXM-4-64) of an Orange Pi 4 Pro (Allwinner
# A733, sun60iw2) running the vendor Debian 13 server image, and switches the
# kiosk session to Xorg so Chromium renders on it.
#
# Why: the vendor server image ships no GPU driver, so Chromium draws every
# pixel on the CPU (llvmpipe). Its kernel has the GPU wired up but no module.
#
#   1. builds the kernel module pvrsrvkm from Orange Pi's kernel tree (DDK
#      24.2.6603887) against the headers the image keeps in /opt;
#   2. installs Orange Pi's proprietary user stack (firmware, Mesa-PVR EGL/GLES/
#      GBM, Xorg modesetting + glamor) from their packages repository, pinned
#      and checked by SHA-256, and gives it priority over the system's Mesa;
#   3. sets DISPLAY_SERVER=xorg for the kiosk: on Wayland (Cage) the PVR GBM
#      refuses the scanout buffers Chromium needs and the browser dies; on X11
#      with ANGLE over EGL it runs on the GPU.
#
# Usage, as root on the board, after setup-kiosk.sh, from this folder:
#   ./gpu-orangepi-bxm.sh && systemctl restart getty@tty1
# Check: chrome://gpu (or CDP SystemInfo.getInfo) says "PowerVR B-Series BXM-4-64".
#
# Undo: rm /etc/ld.so.conf.d/00-pvr-priority.conf /etc/modules-load.d/comanda-gpu.conf
#   && ldconfig, set DISPLAY_SERVER=cage in /etc/default/comanda-kiosk, reboot.
#
# The module is tied to the running kernel: re-run after a kernel update.
# The user stack is Imagination's proprietary driver: do not redistribute it.
# Re-running is safe.
set -euo pipefail

KERNEL_REPO="https://github.com/orangepi-xunlong/linux-orangepi.git"
# Branch orange-pi-6.6-sun60iw2, the commit the vendor 1.1.0 image was built from.
KERNEL_COMMIT="2ac08e8c7cdc28abbdc5c9a9dd812f887ae9c79f"
STACK_URL="https://raw.githubusercontent.com/orangepi-xunlong/rk-rootfs-build/dbb47d7342b5e802bd96108c95dfdcdc4ea249c0/xserver_trixie/xserver-xorg-img-bxm_1.21.1-2_arm64.deb"
STACK_SHA256="83c465d176cc62d856c202ceb6d7d53015652e9ae141131df6568b94045719de"
FW="36.56.104.183"

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root (sudo)." >&2
  exit 1
fi
kver="$(uname -r)"
case "$kver" in
  *-sun60iw2) ;;
  *) echo "Not the Orange Pi sun60iw2 vendor kernel ($kver)." >&2; exit 1 ;;
esac

echo "==> Packages"
apt-get update
apt-get install -y --no-install-recommends build-essential bc flex bison libssl-dev libelf-dev \
  git curl ca-certificates libxcb-dri2-0 xserver-xorg-core xserver-xorg-input-libinput xinit \
  x11-xserver-utils

echo "==> Kernel headers"
if [ ! -d "/lib/modules/${kver}/build" ]; then
  headers_deb="$(find /opt -maxdepth 1 -name 'linux-headers-*.deb' | head -n 1)"
  if [ -z "$headers_deb" ]; then
    echo "No kernel headers in /opt: cannot build the GPU module." >&2
    exit 1
  fi
  dpkg -i "$headers_deb"
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

echo "==> GPU kernel module (pvrsrvkm)"
if ! modinfo -n pvrsrvkm >/dev/null 2>&1; then
  git init -q "$work/linux"
  git -C "$work/linux" remote add origin "$KERNEL_REPO"
  git -C "$work/linux" config core.sparseCheckout true
  printf '/bsp/modules/gpu/img-bxm/\n/bsp/include/\n' >"$work/linux/.git/info/sparse-checkout"
  git -C "$work/linux" fetch -q --depth 1 --filter=blob:none origin "$KERNEL_COMMIT"
  git -C "$work/linux" checkout -q FETCH_HEAD
  km="$work/linux/bsp/modules/gpu/img-bxm/linux/rogue_km"
  # The tree carries a stale build dir with symlinks into the vendor's build
  # machine, and make >= 4.4 rejects ".SECONDARY" next to ".NOTINTERMEDIATE".
  rm -rf "$km/binary_sunxi_linux_nulldrmws_release"
  grep -rl '^\.SECONDARY:' "$km/build/linux" | xargs -r sed -i '/^\.SECONDARY:/d'
  make -C "$km/build/linux/sunxi_linux" -j"$(nproc)" BUILD=release GPU_BUILD_TYPE=release \
    CONFIG_DEVFREQ_GOV_SIMPLE_ONDEMAND=1 KERNELDIR="/lib/modules/${kver}/build" \
    LICHEE_TOOLCHAIN_PATH=/usr/bin LICHEE_CROSS_COMPILER= \
    KCFLAGS="-I$work/linux/bsp/include"
  install -D -m 644 "$km/binary_sunxi_linux_nulldrmws_release/target_aarch64/pvrsrvkm.ko" \
    "/lib/modules/${kver}/extra/pvrsrvkm.ko"
  strip --strip-debug "/lib/modules/${kver}/extra/pvrsrvkm.ko"
  depmod -a
fi
echo pvrsrvkm >/etc/modules-load.d/comanda-gpu.conf

echo "==> GPU user stack"
curl -fsSL -o "$work/stack.deb" "$STACK_URL"
echo "${STACK_SHA256}  $work/stack.deb" | sha256sum -c -
dpkg-deb -x "$work/stack.deb" "$work/stack"
s="$work/stack"
install -m 644 "$s/lib/firmware/rgx.fw.$FW" "$s/lib/firmware/rgx.sh.$FW" /lib/firmware/
# Only the GPU libraries: not the package's libxcvt, OpenCL loader or X config.
for lib in libGLESv1_CM_PVR_MESA libGLESv2_PVR_MESA libPVROCL libPVRScopeServices libVK_IMG \
  libglslcompiler libpvr_dri_support libsrv_um libsutu_display libufwriter libusc; do
  cp -a "$s"/usr/lib/"$lib".so* /usr/lib/
done
mkdir -p /usr/local/lib
cp -a "$s/usr/local/lib/." /usr/local/lib/
# Mesa-PVR's libEGL/libGLESv2/libgbm before the system's Mesa, for every process:
# Chromium's GPU process drops LD_LIBRARY_PATH.
printf '/usr/local/lib\n/usr/lib\n' >/etc/ld.so.conf.d/00-pvr-priority.conf
ldconfig

echo "==> Xorg with the PVR modesetting and glamor"
for f in /usr/lib/xorg/modules/drivers/modesetting_drv.so /usr/lib/xorg/modules/libglamoregl.so; do
  if ! dpkg-divert --list "$f" | grep -q .; then
    dpkg-divert --quiet --add --rename --divert "${f}.debian" "$f"
  fi
done
install -m 755 "$s/usr/lib/xorg/modules/drivers/modesetting_drv.so" /usr/lib/xorg/modules/drivers/
install -m 755 "$s/usr/lib/xorg/modules/libglamoregl.so" /usr/lib/xorg/modules/
install -D -m 644 "$s/etc/X11/xorg.conf.d/20-modesetting.conf" /etc/X11/xorg.conf.d/20-modesetting.conf

echo "==> Kiosk on Xorg"
if [ -f /etc/default/comanda-kiosk ]; then
  sed -i '/^DISPLAY_SERVER=/d; /^GPU_LIBRARY_PATH=/d' /etc/default/comanda-kiosk
  echo 'DISPLAY_SERVER="xorg"' >>/etc/default/comanda-kiosk
fi

modprobe pvrsrvkm
echo "==> Done. Restart the kiosk: systemctl restart getty@tty1"
