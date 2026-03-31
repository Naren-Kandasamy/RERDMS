#!/usr/bin/env bash
# ------------------------------------------------------------------
# RERDMS — Real-Time Emergency Response & Disaster Management System
# Cross-platform startup script (Linux / macOS / WSL)
# For native Windows, use run.bat or run.ps1 instead.
# ------------------------------------------------------------------

set -euo pipefail

BACKEND_PORT=5002
FRONTEND_PORT=8080
DB_PATH="$(pwd)/backend/db_data"

# ── Colour helpers ──────────────────────────────────────────────────
GREEN='\033[0;32m'; BLUE='\033[1;34m'; RED='\033[0;31m'; NC='\033[0m'
log()  { echo -e "${BLUE}[RERDMS]${NC} $1"; }
ok()   { echo -e "${GREEN}[RERDMS]${NC} $1"; }
err()  { echo -e "${RED}[RERDMS ERROR]${NC} $1" >&2; }

# ── Dependency checks ───────────────────────────────────────────────
check_dep() {
  if ! command -v "$1" &>/dev/null; then
    err "$1 is not installed. See REQUIREMENTS.md for installation instructions."
    exit 1
  fi
}

log "Checking dependencies..."
check_dep node
check_dep mongod

# ── DB directory setup ──────────────────────────────────────────────
log "Setting up database directory at $DB_PATH ..."
mkdir -p "$DB_PATH"
[ -f "$DB_PATH/mongod.lock" ] && { log "Removing stale MongoDB lock..."; rm "$DB_PATH/mongod.lock"; }

# ── Cleanup on Ctrl+C ───────────────────────────────────────────────
cleanup() {
  echo ""
  log "Shutting down services..."
  [ -n "${BACKEND_PID:-}" ]  && kill "$BACKEND_PID"  2>/dev/null || true
  [ -n "${FRONTEND_PID:-}" ] && kill "$FRONTEND_PID" 2>/dev/null || true
  # Note: We don't kill mongod if it's already running. If we started it, 
  # manually stopping it is complex across platforms, but let's try pkill
  # for the one we started with this specific dbpath.
  pkill -f "mongod --dbpath $DB_PATH" || true
  ok "Goodbye!"
  exit 0
}
trap cleanup SIGINT SIGTERM

# ── Start MongoDB ───────────────────────────────────────────────────
log "Starting MongoDB on port 27017..."
# We run it in the background
mongod --dbpath "$DB_PATH" --bind_ip 127.0.0.1 >/dev/null 2>&1 &
MONGO_PID=$!

log "Waiting for MongoDB to be ready..."
MAX_RETRIES=15; COUNT=0
until node -e "
  const net = require('net');
  const s   = net.createConnection(27017,'127.0.0.1');
  s.on('connect',()=>{ s.destroy(); process.exit(0); });
  s.on('error', ()=>{ process.exit(1); });
" 2>/dev/null; do
  sleep 1
  (( COUNT++ ))
  if [ "$COUNT" -ge "$MAX_RETRIES" ]; then
    err "MongoDB failed to start after $MAX_RETRIES seconds."
    exit 1
  fi
done
ok "MongoDB is ready."

# ── Seed & Install ──────────────────────────────────────────────────
log "Installing backend dependencies..."
cd backend
npm install --silent

log "Seeding the database..."
node seed.js
cd ..

# ── Start backend ───────────────────────────────────────────────────
log "Starting backend on port $BACKEND_PORT..."
cd backend
node server.js >../backend_output.log 2>&1 &
BACKEND_PID=$!
cd ..

# ── Start frontend ──────────────────────────────────────────────────
log "Starting frontend on port $FRONTEND_PORT..."
cd frontend
npx -y http-server -p "$FRONTEND_PORT" >../frontend_output.log 2>&1 &
FRONTEND_PID=$!
cd ..

# ── Open browser ────────────────────────────────────────────────────
sleep 2
URL="http://localhost:$FRONTEND_PORT"
log "Opening $URL ..."

# Cross-platform open
if [[ "$OSTYPE" == "darwin"* ]]; then
  open "$URL"
elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
  if grep -qi microsoft /proc/version 2>/dev/null; then
    # WSL — use Windows browser
    cmd.exe /c start "$URL" 2>/dev/null || true
  else
    xdg-open "$URL" 2>/dev/null || true
  fi
fi

# ── Summary ─────────────────────────────────────────────────────────
ok "────────────────────────────────────────────────"
ok "  RERDMS is RUNNING"
ok "  Backend  → http://localhost:$BACKEND_PORT"
ok "  Frontend → http://localhost:$FRONTEND_PORT"
ok "  Logs     → backend_output.log / frontend_output.log"
ok "  Press Ctrl+C to stop all services."
ok "────────────────────────────────────────────────"
wait
