#!/usr/bin/env bash
# Ubuntu / Debian VPS Setup Script for Self-Hosted FreeSWITCH + CRM VoIP Bridge
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
RECORDINGS_DIR="${RECORDINGS_DIR:-/var/lib/voip-recordings}"

echo "==> Creating FreeSWITCH recordings directory: $RECORDINGS_DIR"
mkdir -p "$RECORDINGS_DIR"
if id freeswitch >/dev/null 2>&1; then
  chown -R freeswitch:freeswitch "$RECORDINGS_DIR"
fi

echo "==> Installing compression & curl tools (ffmpeg / curl)"
apt-get update -y
apt-get install -y ffmpeg curl

echo "==> Making hangup upload script executable"
chmod +x "$APP_DIR/voip-server/hangup-upload.sh"
if [ ! -e /usr/local/bin/crm-hangup-upload.sh ]; then
  ln -sf "$APP_DIR/voip-server/hangup-upload.sh" /usr/local/bin/crm-hangup-upload.sh
fi

if command -v ufw >/dev/null 2>&1; then
  echo "==> Configuring UFW rules for SIP (5060/5080) & RTP media (16384-32768/udp)"
  ufw allow 5060/udp
  ufw allow 5060/tcp
  ufw allow 5080/udp
  ufw allow 5080/tcp
  ufw allow 16384:32768/udp
  echo "==> Keep ESL port 8021 and Bridge port 4050 bound to 127.0.0.1 (closed to public)"
fi

echo "==> Setup helper finished. Next steps:"
echo "1. Copy SIP trunk XML to /etc/freeswitch/sip_profiles/external/my_sip_trunk.xml"
echo "2. Copy dialplan to /etc/freeswitch/dialplan/crm-outbound.xml and replace domain/secret placeholders"
echo "3. Set strong ESL password in /etc/freeswitch/autoload_configs/event_socket.conf.xml (listen-ip=127.0.0.1)"
echo "4. Start bridge.js via PM2 on 127.0.0.1:4050"
