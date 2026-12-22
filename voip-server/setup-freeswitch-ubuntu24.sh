#!/usr/bin/env bash
# ==============================================================================
# Hostinger Ubuntu 24.04 FreeSWITCH Source Installer & Hardening Script
# Target VPS: srv1250247.hstgr.cloud (72.62.194.28) — Ubuntu 24.04 + CloudPanel
#
# Usage:
#   sudo PUBLIC_IP=72.62.194.28 FS_PASSWORD='StrongPasswordHere' bash voip-server/setup-freeswitch-ubuntu24.sh
# ==============================================================================

set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Please run as root (sudo bash $0)" >&2
  exit 1
fi

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
PUBLIC_IP="${PUBLIC_IP:-72.62.194.28}"
FS_PASSWORD="${FS_PASSWORD:-$(openssl rand -hex 12)}"
SIP_TEST_PASSWORD="${SIP_TEST_PASSWORD:-$(openssl rand -hex 8)}"
VOIP_API_KEY="${VOIP_API_KEY:-$(openssl rand -hex 24)}"
WEBHOOK_SECRET="${WEBHOOK_SECRET:-crm_wh_secret_change_me}"
RECORDINGS_DIR="${RECORDINGS_DIR:-/var/lib/voip-recordings}"
FS_PREFIX="/usr/local/freeswitch"
SRC_DIR="/usr/local/src"

echo "==================================================================="
echo " Installing FreeSWITCH v1.10 from Source on Ubuntu 24.04"
echo " Public IP: $PUBLIC_IP  |  App Dir: $APP_DIR"
echo "==================================================================="

# 1. Install Build & Runtime Dependencies (Ubuntu 24.04 safe packages)
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y \
  build-essential pkg-config uuid-dev zlib1g-dev libjpeg-dev \
  libsqlite3-dev libcurl4-openssl-dev libpcre3-dev libspeexdsp-dev \
  libldns-dev libedit-dev libtiff-dev yasm nasm libopus-dev \
  libsndfile1-dev unzip libspeex-dev libavformat-dev libswscale-dev \
  libswresample-dev liblua5.2-dev liblua5.2-0 cmake libpq-dev \
  unixodbc-dev autoconf automake libtool libtool-bin git curl \
  ffmpeg lame fail2ban python3

mkdir -p "$SRC_DIR"

# 2-5. Compile & Install FreeSWITCH v1.10 (skipped if already installed; pass REBUILD_FS=true to force)
if [ ! -x "$FS_PREFIX/bin/freeswitch" ] || [ "${REBUILD_FS:-false}" = "true" ]; then
  if [ ! -d "$SRC_DIR/libks" ]; then
    git clone https://github.com/signalwire/libks.git "$SRC_DIR/libks"
  else
    git -C "$SRC_DIR/libks" fetch --unshallow --tags || git -C "$SRC_DIR/libks" fetch --tags || true
  fi
  cd "$SRC_DIR/libks"
  rm -rf CMakeCache.txt CMakeFiles
  cmake . -DCMAKE_INSTALL_PREFIX=/usr
  make -j"$(nproc)"
  make install

  if [ ! -d "$SRC_DIR/sofia-sip" ]; then
    git clone https://github.com/freeswitch/sofia-sip.git "$SRC_DIR/sofia-sip"
  else
    git -C "$SRC_DIR/sofia-sip" fetch --tags || true
  fi
  cd "$SRC_DIR/sofia-sip"
  ./bootstrap.sh
  ./configure --prefix=/usr
  make -j"$(nproc)"
  make install

  if [ ! -d "$SRC_DIR/spandsp" ]; then
    git clone https://github.com/freeswitch/spandsp.git "$SRC_DIR/spandsp"
  fi
  cd "$SRC_DIR/spandsp"
  git checkout 0d2e6ac || true
  ./bootstrap.sh
  ./configure --prefix=/usr
  make -j"$(nproc)"
  make install
  ldconfig

  if [ ! -d "$SRC_DIR/freeswitch" ]; then
    git clone https://github.com/signalwire/freeswitch.git -b v1.10 "$SRC_DIR/freeswitch"
  fi
  cd "$SRC_DIR/freeswitch"
  ./bootstrap.sh -j

  sed -i 's|^.*/mod_av$|#&|g' modules.conf || true
  sed -i 's|^applications/mod_signalwire|#applications/mod_signalwire|g' modules.conf || true
  sed -i 's|^endpoints/mod_verto|#endpoints/mod_verto|g' modules.conf || true

  ./configure --prefix="$FS_PREFIX" CFLAGS="-Wno-error=deprecated-declarations" CXXFLAGS="-Wno-error=deprecated-declarations"
  make -j"$(nproc)"
  make install
  make cd-sounds-install cd-moh-install
fi

# Install default FreeSWITCH XML configs if missing (make install does not install conf/ unless make samples is run)
if [ ! -f "$FS_PREFIX/conf/vars.xml" ] && [ -d "$SRC_DIR/freeswitch" ]; then
  cd "$SRC_DIR/freeswitch"
  make samples
fi

# 6. Dedicated freeswitch user + permissions + symlinks
if ! id freeswitch >/dev/null 2>&1; then
  groupadd -r freeswitch || true
  useradd -r -g freeswitch -d "$FS_PREFIX" -s /usr/sbin/nologin freeswitch
fi

mkdir -p "$RECORDINGS_DIR" "$FS_PREFIX/log" "$FS_PREFIX/conf/autoload_configs" "$FS_PREFIX/conf/dialplan" "$FS_PREFIX/conf/sip_profiles/external"
touch "$FS_PREFIX/log/freeswitch.log"
chown -R freeswitch:freeswitch "$FS_PREFIX" "$RECORDINGS_DIR"

ln -sf "$FS_PREFIX/bin/freeswitch" /usr/local/bin/freeswitch
ln -sf "$FS_PREFIX/bin/fs_cli" /usr/local/bin/fs_cli

# Link hangup MP3 compression + CRM upload script
chmod +x "$APP_DIR/voip-server/hangup-upload.sh"
ln -sf "$APP_DIR/voip-server/hangup-upload.sh" /usr/local/bin/crm-hangup-upload.sh

# 7. Configure Hostinger Public IP (72.62.194.28), SIP test password & Event Socket (127.0.0.1:8021)
VARS_XML="$FS_PREFIX/conf/vars.xml"
if [ -f "$VARS_XML" ]; then
  cp "$VARS_XML" "${VARS_XML}.bak"
  sed -i "s|external_rtp_ip=stun:stun.freeswitch.org|external_rtp_ip=${PUBLIC_IP}|g" "$VARS_XML"
  sed -i "s|external_sip_ip=stun:stun.freeswitch.org|external_sip_ip=${PUBLIC_IP}|g" "$VARS_XML"
  sed -i "s|default_password=1234|default_password=${SIP_TEST_PASSWORD}|g" "$VARS_XML"
fi

cat > "$FS_PREFIX/conf/autoload_configs/event_socket.conf.xml" <<EOF
<configuration name="event_socket.conf" description="Socket Client">
  <settings>
    <param name="nat-map" value="false"/>
    <param name="listen-ip" value="127.0.0.1"/>
    <param name="listen-port" value="8021"/>
    <param name="password" value="${FS_PASSWORD}"/>
  </settings>
</configuration>
EOF

# Install CRM Dialplan XML into /usr/local/freeswitch/conf/dialplan/
cp "$APP_DIR/voip-server/freeswitch-dialplan.xml" "$FS_PREFIX/conf/dialplan/crm-outbound.xml"
sed -i "s|YOUR_WEBHOOK_SECRET|${WEBHOOK_SECRET}|g" "$FS_PREFIX/conf/dialplan/crm-outbound.xml"

chown -R freeswitch:freeswitch "$FS_PREFIX/conf"

# 8. Create systemd service (freeswitch.service)
cat > /etc/systemd/system/freeswitch.service <<EOF
[Unit]
Description=FreeSWITCH Open Source Media Platform
After=network.target network-online.target mysql.service
Wants=network-online.target

[Service]
Type=forking
User=freeswitch
Group=freeswitch
LimitCORE=infinity
LimitNOFILE=100000
LimitNPROC=60000
LimitSTACK=250000
LimitRTPRIO=infinity
LimitRTTIME=7000000
ExecStart=${FS_PREFIX}/bin/freeswitch -u freeswitch -g freeswitch -ncwait -nonat
ExecReload=${FS_PREFIX}/bin/fs_cli -x "reloadxml"
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now freeswitch

# 9. Configure UFW (SIP 5060/5080 + RTP 16384:32768/udp; ESL 8021 & Bridge 4050 stay 127.0.0.1 only)
if command -v ufw >/dev/null 2>&1; then
  ufw allow 5060/udp
  ufw allow 5060/tcp
  ufw allow 5080/udp
  ufw allow 5080/tcp
  ufw allow 16384:32768/udp
fi

# 10. Configure Fail2Ban for FreeSWITCH SIP brute-force protection
cat > /etc/fail2ban/jail.d/freeswitch-crm.conf <<EOF
[freeswitch]
enabled  = true
port     = 5060,5080
protocol = all
filter   = freeswitch
logpath  = ${FS_PREFIX}/log/freeswitch.log
maxretry = 6
findtime = 600
bantime  = 86400
action   = ufw
EOF

systemctl enable --now fail2ban
systemctl restart fail2ban

echo ""
echo "==================================================================="
echo " FreeSWITCH Installed & Running on Hostinger ($PUBLIC_IP)"
echo "==================================================================="
echo " FreeSWITCH Status : $(systemctl is-active freeswitch)"
echo " ESL Host / Port   : 127.0.0.1:8021"
echo " FS_PASSWORD       : $FS_PASSWORD"
echo " VOIP_API_KEY      : $VOIP_API_KEY"
echo " Softphone Exts    : 1001..1019  (SIP Pass: $SIP_TEST_PASSWORD)"
echo ""
echo " Next Step 1 — Start CRM VoIP Bridge with PM2:"
echo "   VOIP_BRIDGE_PORT=4050 VOIP_ENGINE=freeswitch VOIP_API_KEY='${VOIP_API_KEY}' \\"
echo "   FS_HOST=127.0.0.1 FS_PORT=8021 FS_PASSWORD='${FS_PASSWORD}' FS_TRUNK_GATEWAY=my_sip_trunk \\"
echo "   pm2 start '${APP_DIR}/voip-server/bridge.js' --name crm-voip-bridge && pm2 save"
echo ""
echo " Next Step 2 — Add your Indian SIP Trunk XML to:"
echo "   ${FS_PREFIX}/conf/sip_profiles/external/my_sip_trunk.xml"
echo "   then run: fs_cli -x 'sofia profile external rescan'"
echo "==================================================================="
