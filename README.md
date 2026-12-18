# OpsPulse – Real-Time Operations Platform

## Project Overview

OpsPulse is a real-time device monitoring platform built for monitoring device activity, processing incoming events, detecting abnormal conditions, and managing incidents.

The platform provides a live dashboard for operators to monitor devices, view events, manage rules, and respond to incidents.

## Features

- Device registration and monitoring.
- Real-time event ingestion.
- Duplicate event detection.
- Out-of-order event handling.
- Device offline detection.
- Automatic incident creation based on rules.
- Incident acknowledgement and resolution.
- Real-time dashboard updates using Socket.IO.
- Device simulator for generating events.
- Offline event buffering and replay after reconnection.
- Basic health monitoring endpoint.

## Technology Stack

**Frontend**
- React
- Vite
- Socket.IO Client

**Backend**
- Node.js
- Express.js
- Socket.IO

**Storage**
- JSON file-based persistence

## Project Structure

```text
appscrip-operations-platform/
│
├── client/
│   └── src/
│       ├── App.jsx
│       └── style.css
│
├── server/
│   ├── index.js
│   ├── store.js
│   └── data.json
│
├── simulator.js
├── package.json
├── package-lock.json
├── index.html
└── vite.config.js
```

## Installation

### Prerequisites

- Node.js
- npm
- Visual Studio Code (recommended)

### Run on Windows

1. Open the project folder in VS Code.
2. Open the terminal using `Ctrl + ``.
3. Install dependencies:

```bash
npm install
```

4. Start the application:

```bash
npm run dev
```

5. Open the frontend in your browser:

```text
http://127.0.0.1:5173
```

The backend runs on port `4000`.

## Run the Device Simulator

Open a second terminal in the project folder and execute:

```bash
node simulator.js DEV-001
```

The simulator demonstrates:

- Event generation.
- Temporary device disconnection.
- Offline event buffering.
- Device reconnection.
- Buffered event replay.

## Health Check

Open the following URL to check backend availability:

```text
http://127.0.0.1:4000/api/health
```

## Production Build

To generate the frontend production build, run:

```bash
npm run build
```

The generated frontend files are placed in the `dist` directory.

## Storage Note

The current implementation uses JSON file-based storage. This is suitable for the local prototype. A production deployment should use persistent database storage.

## Future Improvements

- Database integration with PostgreSQL or MongoDB.
- Authentication and role-based access control.
- Persistent message queues.
- External notification integrations.
- Production deployment and monitoring.
- Automated unit and integration tests.

## Assignment

Built as part of the Appscrip Forward Deployed Engineer Assignment.

**Project:** OpsPulse – Real-Time Operations Platform