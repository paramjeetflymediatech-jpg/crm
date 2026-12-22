#!/usr/bin/env bash
# Compresses FreeSWITCH stereo .wav recording to compact stereo .mp3 (~90% smaller),
# uploads call status + recording to the CRM webhook, and deletes the temporary
# FreeSWITCH file ONLY after the CRM confirms HTTP 200/201.

set -u

CALL_SID="${1:-}"
DIRECTION="${2:-outbound}"
DID_NUMBER="${3:-}"
FROM_NUMBER="${4:-}"
TO_NUMBER="${5:-}"
STATUS="${6:-completed}"
DURATION="${7:-0}"
REC_WAV="${8:-}"
WEBHOOK_URL="${9:-}"
WEBHOOK_SECRET="${10:-}"

if [ -z "$WEBHOOK_URL" ] || [ -z "$WEBHOOK_SECRET" ]; then
  echo "[hangup-upload] Missing WEBHOOK_URL or WEBHOOK_SECRET for call_sid=${CALL_SID}" >&2
  exit 1
fi

UPLOAD_FILE=""
if [ -n "$REC_WAV" ] && [ -s "$REC_WAV" ]; then
  MP3_FILE="${REC_WAV%.wav}.mp3"
  if command -v ffmpeg >/dev/null 2>&1; then
    if ffmpeg -y -loglevel error -i "$REC_WAV" -codec:a libmp3lame -b:a 48k -ac 2 "$MP3_FILE"; then
      rm -f "$REC_WAV"
      UPLOAD_FILE="$MP3_FILE"
    else
      UPLOAD_FILE="$REC_WAV"
    fi
  elif command -v lame >/dev/null 2>&1; then
    if lame --quiet -m s -b 48 "$REC_WAV" "$MP3_FILE"; then
      rm -f "$REC_WAV"
      UPLOAD_FILE="$MP3_FILE"
    else
      UPLOAD_FILE="$REC_WAV"
    fi
  else
    UPLOAD_FILE="$REC_WAV"
  fi
fi

CURL_ARGS=(
  -sS
  -o /tmp/crm-voip-upload-"${CALL_SID}".resp
  -w "%{http_code}"
  -X POST "$WEBHOOK_URL"
  -H "x-voip-secret: $WEBHOOK_SECRET"
  -F "call_sid=$CALL_SID"
  -F "direction=$DIRECTION"
  -F "did_number=$DID_NUMBER"
  -F "from_number=$FROM_NUMBER"
  -F "to_number=$TO_NUMBER"
  -F "status=$STATUS"
  -F "duration=$DURATION"
)

if [ -n "$UPLOAD_FILE" ] && [ -s "$UPLOAD_FILE" ]; then
  CURL_ARGS+=(-F "file=@$UPLOAD_FILE")
fi

HTTP_CODE=$(curl "${CURL_ARGS[@]}" || echo "000")
rm -f "/tmp/crm-voip-upload-${CALL_SID}.resp"

if [ "$HTTP_CODE" = "200" ] || [ "$HTTP_CODE" = "201" ]; then
  if [ -n "$UPLOAD_FILE" ] && [ -f "$UPLOAD_FILE" ]; then
    rm -f "$UPLOAD_FILE"
  fi
  exit 0
else
  echo "[hangup-upload] CRM webhook returned HTTP $HTTP_CODE for call_sid=${CALL_SID}; keeping local file: $UPLOAD_FILE" >&2
  exit 1
fi
