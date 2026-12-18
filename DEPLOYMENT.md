# OpsPulse – Deployment Documentation

## 1. Overview

OpsPulse is currently configured to run locally using Node.js, Express, React, Vite, and Socket.IO.

This document describes the deployment approach for hosting the application and preparing it for production.

## 2. Current Local Setup

### Prerequisites

- Node.js
- npm
- Git

### Installation

```bash
npm install
```

### Start the Application

```bash
npm run dev
```

The frontend is available at:

```text
http://127.0.0.1:5173
```

The backend runs on:

```text
http://127.0.0.1:4000
```

### Production Build

```bash
npm run build
```

The generated frontend assets are stored in the `dist` directory.

## 3. Proposed Cloud Deployment

The application can be deployed using the following services:

| Component | Proposed Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Source code | GitHub |
| Production database | PostgreSQL |
| Future event processing | Redis or message broker |

The frontend communicates with the deployed backend using HTTPS REST APIs and Socket.IO.

## 4. Environment Configuration

The frontend should use an environment variable for the backend URL:

```text
VITE_API_URL=https://your-backend-domain
```

The backend should use environment variables for configuration, including:

```text
PORT=4000
CLIENT_ORIGIN=https://your-frontend-domain
OFFLINE_TIMEOUT=90000
```

The actual backend configuration must be updated to read these variables before deployment.

## 5. Production Deployment Steps

### Frontend

1. Push the source code to GitHub.
2. Import the repository into Vercel.
3. Configure the frontend root directory as `client`, if using the current project structure and build configuration.
4. Configure the Vite build command and output directory.
5. Set the backend API URL environment variable.
6. Deploy the frontend.

### Backend

1. Connect the GitHub repository to Render.
2. Configure the backend service to run `node server/index.js`.
3. Configure the required environment variables.
4. Configure CORS to allow the deployed frontend origin.
5. Configure persistent storage or a production database.
6. Deploy the backend.

The frontend and backend must use the same deployed backend URL for REST and Socket.IO communication.

## 6. Monitoring and Health Checks

The backend exposes a health endpoint:

```text
/api/health
```

It can be used to check whether the backend is responding.

For production, additional monitoring should include:

- Server availability.
- API response times.
- Event ingestion failures.
- Duplicate event counts.
- Offline device counts.
- Incident creation failures.
- Socket.IO connection status.
- Storage and database health.

## 7. Scaling Strategy

For a larger deployment:

- Replace JSON file storage with PostgreSQL.
- Introduce Redis or a message broker for event processing.
- Use background workers for rule evaluation.
- Run multiple backend instances behind a load balancer.
- Use a shared Socket.IO adapter when scaling across instances.
- Add centralized logging and monitoring.
- Use persistent storage and automated backups.

## 8. Reliability Considerations

- Use persistent database storage.
- Validate incoming events.
- Protect APIs with authentication and authorization.
- Configure retry and error-handling mechanisms.
- Monitor device heartbeat and offline status.
- Ensure buffered events can be replayed safely.
- Use idempotent event processing to prevent duplicate incidents.

## 9. Current Limitations

The current prototype uses JSON file-based persistence and is designed for local evaluation.

A deployment using an ephemeral filesystem may lose JSON data after a restart or redeployment. Persistent storage or a managed database is required to retain production data reliably.

Authentication, distributed processing, high availability, and external notification integrations are future improvements.

## 10. Conclusion

OpsPulse demonstrates the core workflow of a real-time device monitoring platform.

The proposed deployment architecture separates frontend hosting, backend services, and persistent data storage to support future production requirements.