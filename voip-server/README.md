# Self-Hosted CRM Cloud VoIP Server Setup

This folder turns your CRM into **your own MyOperator-like Cloud Telephony platform** using FreeSWITCH (or Asterisk) + a business SIP Trunk on your Hostinger VPS.

---

## Architecture Flow

1. **Outbound Click-to-Call (Web CRM & Mobile App):**
   - Agent clicks **Cloud VoIP Call** on a Lead (`/leads/[id]` in Web CRM or Lead Profile in Mobile App).
   - CRM creates a `CallLog` (`initiated`) and calls `http://127.0.0.1:4050/originate`.
   - `voip-server/bridge.js` sends a `bgapi originate` over FreeSWITCH ESL (`127.0.0.1:8021`) passing `crm_webhook_url` & `crm_webhook_secret`.
   - FreeSWITCH dials **Leg A (Agent mobile `+91` or SIP extension)** → once answered, bridges **Leg B (Lead mobile)** → records **both voices in stereo**.
2. **Dynamic Inbound DID Routing (`/api/calls/voip/route`):**
   - When a customer calls a company's DID back, FreeSWITCH queries `http://127.0.0.1:3000/api/calls/voip/route?did=...&caller=...&format=bridge`.
   - CRM looks up the matching company & Lead's assigned rep first (plus active admins/agents) and returns their phones to FreeSWITCH.
3. **MP3 Compression & Auto Cleanup (`hangup-upload.sh`):**
   - On hangup, `voip-server/hangup-upload.sh` compresses `.wav` → stereo **`.mp3` (48 kbps, ~90% smaller)**, uploads it to `/api/calls/voip/webhook`, and deletes the temp file from `/var/lib/voip-recordings/` once CRM confirms `HTTP 200`.

---

## Quick Start on Your Hostinger Ubuntu 24.04 VPS (`srv1250247.hstgr.cloud`)

1. **Compile & Configure FreeSWITCH + Fail2Ban + UFW + `ffmpeg` (all-in-one script):**
   ```bash
   sudo PUBLIC_IP=72.62.194.28 WEBHOOK_SECRET=YOUR_COMPANY_VOIP_WEBHOOK_SECRET \
     bash voip-server/setup-freeswitch-ubuntu24.sh
   ```
   This installs FreeSWITCH `v1.10` from source under `/usr/local/freeswitch`, pins NAT RTP/SIP IPs to `72.62.194.28`, locks ESL (`127.0.0.1:8021`), opens SIP/RTP in UFW, enables Fail2Ban, sets up `freeswitch.service`, and prints your generated `FS_PASSWORD`, `VOIP_API_KEY`, and test SIP extension password (`1001`–`1019`).
2. **Add Your Indian SIP Trunk** (once KYC completes):
   - Create `/usr/local/freeswitch/conf/sip_profiles/external/my_sip_trunk.xml` and run `fs_cli -x "sofia profile external rescan"`.
   - *(While waiting for KYC, register two Zoiper/Linphone apps on `72.62.194.28:5060` as extensions `1001` and `1002` to test Click-to-Call + stereo MP3 recording immediately.)*
3. **Start the VoIP Bridge HTTP Server** (runs locally on `127.0.0.1:4050` alongside `crm-demo`):
   ```bash
   VOIP_BRIDGE_PORT=4050 \
   VOIP_ENGINE=freeswitch \
   VOIP_API_KEY=$(openssl rand -hex 24) \
   FS_HOST=127.0.0.1 \
   FS_PORT=8021 \
   FS_PASSWORD=YOUR_FS_ESL_PASSWORD \
   FS_TRUNK_GATEWAY=my_sip_trunk \
   pm2 start voip-server/bridge.js --name crm-voip-bridge
   pm2 save
   ```
4. **Run CRM Database Migration** (if not yet applied):
   ```bash
   node src/migrations/004_custom_voip.js
   ```
5. **Enable per Company in CRM Super Admin (`/admin` → VoIP):**
   - Toggle **Enable Cloud VoIP Integration**.
   - Set **Bridge Server URL:** `http://127.0.0.1:4050`, **Assigned DID**, and **Bridge API Key**, then save.
