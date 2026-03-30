#!/bin/bash

# --- Real-Time Emergency Response & Disaster Management System (RERDMS) ---
# Unified Startup Script for macOS

# 1. Configuration
BACKEND_PORT=5002
FRONTEND_PORT=8080
DB_PATH="$(pwd)/backend/db_data"
LOG_FILE="$(pwd)/startup.log"

# Function to log messages
log() {
    echo -e "\033[1;34m[RERDMS]\033[0m $1"
}

# Function to handle shutdown
cleanup() {
    echo ""
    log "Shutting down services..."
    # Kill process groups to catch all descendants
    [ -n "$BACKEND_PID" ] && kill $BACKEND_PID 2>/dev/null
    [ -n "$FRONTEND_PID" ] && kill $FRONTEND_PID 2>/dev/null
    [ -n "$MONGO_PID" ] && kill $MONGO_PID 2>/dev/null
    
    # Alternative pkill for safety
    pkill -f "node server.js"
    pkill -f "http-server -p $FRONTEND_PORT"
    # Note: We won't kill mongod if it's a shared service, 
    # but since we're running it locally with --dbpath, let's stop it.
    [ -f "$DB_PATH/mongod.lock" ] && pkill -f "mongod --dbpath $DB_PATH"
    
    log "Cleanup complete. Goodbye!"
    exit
}

# Trap Ctrl+C (SIGINT)
trap cleanup SIGINT

# 2. Dependency Checks
log "Checking system dependencies..."

# Check Homebrew
if ! command -v brew &> /dev/null; then
    log "Homebrew not found. Installing..."
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
fi

# Check Node.js
if ! command -v node &> /dev/null; then
    log "Node.js not found. Installing..."
    brew install node
fi

# Check MongoDB
if ! command -v mongod &> /dev/null; then
    log "MongoDB not found. Installing Community Edition..."
    brew tap mongodb/brew
    brew install mongodb-community
else
    log "MongoDB detected at $(which mongod)"
fi

# 3. Environment Setup
log "Setting up database environment..."
mkdir -p "$DB_PATH"

# Resolve possible locked instance
if [ -f "$DB_PATH/mongod.lock" ]; then
    log "Removing stale MongoDB lock..."
    rm "$DB_PATH/mongod.lock"
fi

# 4. Starting MongoDB
log "Starting MongoDB on default port 27017..."
# We'll run it in the background
mongod --dbpath "$DB_PATH" --bind_ip 127.0.0.1 > /dev/null 2>&1 &
MONGO_PID=$!

# Wait for MongoDB to be ready
log "Waiting for MongoDB to initialize..."
MAX_RETRIES=10
COUNT=0
while ! nc -z localhost 27017; do
  sleep 1
  ((COUNT++))
  if [ $COUNT -ge $MAX_RETRIES ]; then
    log "Error: MongoDB failed to start. Check if port 27017 is in use."
    exit 1
  fi
done
log "MongoDB is ready."

# 5. Database Seeding
log "Seeding the database..."
cd "backend"
npm install --silent
node seed.js
cd ..

# 6. Launching Backend
log "Launching Express Backend on port $BACKEND_PORT..."
cd "backend"
node server.js > ../backend_output.log 2>&1 &
BACKEND_PID=$!
cd ..

# 7. Launching Frontend
log "Launching Static Frontend on port $FRONTEND_PORT..."
cd "frontend"
# Use http-server via npx
npx -y http-server -p $FRONTEND_PORT > ../frontend_output.log 2>&1 &
FRONTEND_PID=$!
cd ..

# 8. Opening Browser
log "Opening RERDMS Dashboard..."
sleep 2 # Give frontend a second to bind
open "http://localhost:$FRONTEND_PORT"

log "--------------------------------------------------------"
log "RERDMS is now RUNNING!"
log "Backend: http://localhost:$BACKEND_PORT"
log "Dashboard: http://localhost:$FRONTEND_PORT"
log "Logs: Check backend_output.log and frontend_output.log"
log "Press Ctrl+C to stop all services."
log "--------------------------------------------------------"

# Keep the script alive
wait
