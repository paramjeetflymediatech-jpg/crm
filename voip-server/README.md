# Self-Hosted CRM Cloud VoIP Server Setup

This folder turns your CRM into **your own MyOperator-like Cloud Telephony platform** using FreeSWITCH or Asterisk + a business SIP Trunk.

---

## Architecture Flow

1. **Agent clicks "Cloud VoIP Call" on a Lead in the CRM** (`/leads/[id]`)
2. CRM creates a `CallLog` (`initiated`) and calls `POST <VOIP_SERVER_URL>/originate`
3. `voip-server/bridge.js` sends a `bgapi originate` (FreeSWITCH ESL) or `Originate` (Asterisk AMI) command
4. Your SIP Trunk calls **Leg A (Agent mobile or SIP softphone extension)** first; once answered, it bridges **Leg B (Lead's phone number)**
5. FreeSWITCH / Asterisk records **both voices cleanly in stereo** (`.wav`) and pushes hangup status + audio file directly to:
   - `POST https://<YOUR_CRM_DOMAIN>/api/calls/voip/webhook` with header `x-voip-secret: <VOIP_WEBHOOK_SECRET>`
6. CRM saves the recording into `public/uploads/call-recordings/`, attaches it to the Lead's Call Log, and notifies your team in real time via Socket.IO.

---

## Quick Start on Your Linux VPS

1. **Install FreeSWITCH** (or Asterisk) and configure your Indian SIP Trunk + Virtual DID number using:
   - [`freeswitch-dialplan.xml`](./freeswitch-dialplan.xml) OR [`asterisk-pjsip-dialplan.conf`](./asterisk-pjsip-dialplan.conf)
2. **Start the VoIP Bridge HTTP Server** (runs standalone with Node 18+, zero extra npm packages):
   ```bash
   VOIP_BRIDGE_PORT=4050 \
   VOIP_ENGINE=freeswitch \
   VOIP_API_KEY=your-bridge-api-key \
   FS_HOST=127.0.0.1 \
   FS_PORT=8021 \
   FS_PASSWORD=ClueCon \
   FS_TRUNK_GATEWAY=my_sip_trunk \
   pm2 start voip-server/bridge.js --name crm-voip-bridge
   ```
3. **Run CRM Database Migration** (or let `server.js` auto-add columns on startup):
   ```bash
   node src/migrations/004_custom_voip.js
   ```
4. **Enable per Company as Super Admin**:
   - Open CRM **Admin Panel (`/admin`) → VoIP** button on the target company
   - Check **Enable Cloud VoIP Integration**
   - Enter Assigned DID Number, Bridge URL (e.g. `http://127.0.0.1:4050` or `https://voip.yourdomain.com`), and Bridge API Key
   - Copy the auto-generated **Webhook Secret** into your FreeSWITCH / Asterisk hangup hook.
