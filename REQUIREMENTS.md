# RERDMS — Prerequisites & System Requirements

This document outlines the software required to run the **Real-Time Emergency Response & Disaster Management System (RERDMS)** on your local machine.

---

## Core Dependencies

| Software | Version | Purpose |
|---|---|---|
| **Node.js** | `v18.x` or higher | Runs the Express backend and handles dependencies via `npm`. |
| **MongoDB** | `v6.x` or higher | Primary database for storing incidents, responders, and geospatial data. |
| **npm / npx** | (Bundled with Node) | Package management and running local utilities (like `http-server`). |

---

## Installation Guide

### Windows (Recommended)

1.  **Node.js**: Download the **LTS** installer from [nodejs.org](https://nodejs.org).
2.  **MongoDB**: 
    - Download **MongoDB Community Server** from [mongodb.com/try/download/community](https://www.mongodb.com/try/download/community).
    - Select "Complete" installation and ensure "Install MongoDB as a Service" is checked.
3.  **PowerShell Execution Policy** (One-time):
    - Open PowerShell as Administrator and run:
      ```powershell
      Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
      ```
    - This allows you to run the `.\run.ps1` automation script.

### macOS (Homebrew)

```bash
# 1. Install Node.js
brew install node

# 2. Install MongoDB
brew tap mongodb/brew
brew install mongodb-community
brew services start mongodb-community
```

### Linux (Ubuntu/Debian)

```bash
# 1. Install Node.js (via NodeSource)
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# 2. Install MongoDB
# Follow the official guide: https://www.mongodb.com/docs/manual/tutorial/install-mongodb-on-ubuntu/
sudo systemctl start mongod
```

---

## Optional Tools

-   **MongoDB Compass**: A GUI for inspecting your database visually. [Download here](https://www.mongodb.com/products/compass).
-   **Postman / Insomnia**: For testing the REST API endpoints manually.
-   **Terminal**: 
    -   **Windows**: Windows Terminal (PowerShell or Command Prompt).
    -   **Linux/macOS**: Any bash-compatible terminal.
