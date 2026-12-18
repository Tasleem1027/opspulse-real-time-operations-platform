# OpsPulse – Architecture Documentation

## 1. Architecture Overview

OpsPulse follows a simple client-server architecture.

The React frontend communicates with the Node.js and Express backend through REST APIs. Socket.IO provides real-time communication between the backend and frontend.

The backend processes device events, evaluates monitoring rules, manages incidents, and stores application data in a JSON file.

## 2. Technology Choices

| Component | Technology | Purpose |
|---|---|---|
| Frontend | React | Operator dashboard |
| Frontend tooling | Vite | Development and production build |
| Backend | Node.js | Application runtime |
| API framework | Express.js | REST API endpoints |
| Real-time communication | Socket.IO | Live updates |
| Client communication | Socket.IO Client | Receive live updates |
| Storage | JSON file | Prototype data persistence |
| Simulator | Node.js | Simulate device activity |

## 3. Main Components

### Device Simulator

The simulator generates device events and sends them to the backend.

It demonstrates:
- Normal event generation.
- Device disconnection.
- Offline event buffering.
- Reconnection.
- Replay of buffered events.

### Backend Server

The Express server handles:
- Device registration.
- Event ingestion and validation.
- Duplicate event detection.
- Out-of-order event handling.
- Device status tracking.
- Rule evaluation.
- Incident creation and management.
- Simulator operations.
- Health checks.

### Rules Engine

The rules engine evaluates incoming events against configured conditions.

Examples:
- Temperature exceeds a configured threshold.
- A device reports a specified event type.
- A device stops reporting and becomes offline.

When a rule matches, the system creates an incident for operator investigation.

### Incident Management

Operators can:
- View incidents.
- Acknowledge incidents.
- Resolve incidents.
- Inspect incident details.

### Frontend Dashboard

The React dashboard provides:
- Device status monitoring.
- Live event updates.
- Incident management.
- Rule management.
- Operational statistics.
- Simulator controls and notifications.

### Storage Layer

The application uses JSON file-based persistence to store devices, events, rules, incidents, and device event queues.

This approach keeps the prototype simple. A production system should use a dedicated database.

## 4. Event Processing Flow

1. The device simulator generates an event.
2. The backend receives the event through an API endpoint.
3. The backend validates the event.
4. Duplicate event IDs are checked.
5. Event timestamps are considered to handle out-of-order delivery.
6. The event is stored.
7. The rules engine evaluates the event.
8. Matching rules create incidents.
9. Socket.IO broadcasts relevant updates.
10. The dashboard displays the latest information.

## 5. Offline and Reconnection Flow

1. The backend detects that a device has stopped reporting.
2. The device is marked offline.
3. An offline incident is created.
4. The simulator buffers events while disconnected.
5. The device reconnects and sends a new event.
6. The backend updates the device status.
7. Previously buffered events are replayed.
8. The offline incident is resolved when the device reconnects.

## 6. Reliability Decisions and Trade-offs

### Duplicate Events

Event IDs are tracked to avoid processing the same event multiple times.

### Out-of-Order Events

Event timestamps are used to identify delayed events and avoid treating older events as the latest device state.

### Offline Devices

A configurable timeout is used to identify devices that stop reporting.

### Buffered Events

The simulator demonstrates buffering and replay after reconnection. The backend maintains device event queues for replay.

### Persistence

JSON file storage is used for simplicity. It is not suitable for high-concurrency production workloads.

### Real-Time Updates

Socket.IO allows dashboard updates without requiring page refreshes.

## 7. Current Limitations

- JSON file storage is not a scalable database.
- The application does not currently use a distributed message broker.
- Authentication and role-based access control are not implemented.
- Notifications are application-level real-time notifications, not an external notification service.
- The current architecture is designed as a local prototype rather than a highly available production system.

## 8. Future Architecture Improvements

- PostgreSQL for persistent structured data.
- Redis or a message broker for event processing and distributed coordination.
- Dedicated background workers for rule evaluation.
- Authentication and role-based access control.
- External notification integrations.
- Centralized logs and monitoring.
- Horizontal scaling and load balancing.

## 9. Conclusion

OpsPulse demonstrates an end-to-end real-time device monitoring workflow, including event ingestion, rule evaluation, incident management, device disconnection, buffering, reconnection, and event replay.

The architecture prioritizes simplicity and clear system boundaries while identifying the improvements required for production deployment.