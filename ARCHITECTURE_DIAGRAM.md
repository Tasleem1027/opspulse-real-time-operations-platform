# OpsPulse – System Architecture Diagram

## 1. High-Level Architecture

```mermaid
flowchart TD
    A[Device Simulator] -->|Device Events| B[Express Backend]
    B --> C[Event Validation]
    C --> D[Duplicate Detection]
    D --> E[Event Processing]
    E --> F[JSON File Storage]
    E --> G[Rules Engine]
    G -->|Matching Rule| H[Incident Management]
    H --> F
    B <-->|REST API| I[React Dashboard]
    B -->|Socket.IO Events| I
    I --> J[Operator]
```

## 2. Offline and Reconnection Flow

```mermaid
flowchart TD
    A[Device Simulator] --> B{Device Connected?}
    B -->|Yes| C[Send Events to Backend]
    B -->|No| D[Buffer Events]
    D --> E[Device Reconnects]
    E --> F[Send Reconnection Event]
    F --> G[Replay Buffered Events]
    G --> H[Backend Processes Events]
    H --> I[Update Dashboard]
```

## 3. Component Responsibilities

| Component | Responsibility |
|---|---|
| Device Simulator | Generates events and simulates disconnection |
| Express Backend | Handles APIs and event processing |
| Validation | Checks incoming event data |
| Duplicate Detection | Prevents duplicate event processing |
| Rules Engine | Evaluates configured monitoring rules |
| Incident Management | Creates and updates incidents |
| JSON Storage | Persists application data |
| Socket.IO | Sends real-time updates |
| React Dashboard | Displays operational information |

## 4. Communication Model

- REST APIs are used for device event ingestion and operator actions.
- Socket.IO is used for real-time dashboard updates.
- JSON file storage is used for prototype persistence.
- The simulator demonstrates offline buffering and replay after reconnection.

## 5. Architecture Summary

OpsPulse uses a client-server architecture with a React frontend and a Node.js/Express backend.

The backend processes device events, evaluates rules, manages incidents, and broadcasts updates through Socket.IO. The simulator demonstrates device disconnection, buffering, reconnection, and replay.