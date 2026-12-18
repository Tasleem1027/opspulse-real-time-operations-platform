
import { loadEnvFile } from "node:process";

try {
  loadEnvFile(".env");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { randomUUID } from "node:crypto";
import { initStore, save, closeStore } from "./store.js";

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: "*" } });

app.use(cors());
app.use(express.json({ limit: "1mb" }));

const PORT = Number(process.env.PORT || 4000);
const OFFLINE_TIMEOUT = Number(process.env.OFFLINE_TIMEOUT_MS || 90000);
const MAX_EVENTS = 1000;
const MAX_PROCESSED_IDS = 50000;
const MAX_BUFFERED_EVENTS = 10000;

const now = () => new Date().toISOString();
const emit = (type, data) => io.emit(type, data);
const route = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

let db;
let writeQueue = Promise.resolve();

function restore(snapshot) {
  for (const key of Object.keys(db)) delete db[key];
  Object.assign(db, snapshot);
}

// Serialize full-state writes so simultaneous requests don't overwrite
// each other's database snapshots.
function persist() {
  const snapshot = structuredClone(db);
  const operation = writeQueue.then(() => save(snapshot));
  writeQueue = operation.catch(() => {});
  return operation;
}

function notify(type, title, message, extra = {}) {
  const notification = {
    id: randomUUID(),
    type,
    title,
    message,
    createdAt: now(),
    ...extra
  };
  emit("notification:new", notification);
  return notification;
}

function validateEvent(body) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return "Invalid request body";
  if (!body.deviceId || !body.type || !body.timestamp)
    return "deviceId, type and timestamp are required";
  if (!body.payload || typeof body.payload !== "object" || Array.isArray(body.payload))
    return "payload must be an object";
  if (!Number.isFinite(Date.parse(body.timestamp)))
    return "Invalid event timestamp";
  if (String(body.type).length > 100)
    return "Event type is too long";
  if (body.id !== undefined && (typeof body.id !== "string" || !body.id.trim()))
    return "Event id must be a non-empty string";
  return null;
}

function incidentFor(rule, event, message) {
  const existing = db.incidents.find(i =>
    i.ruleId === rule.id &&
    i.deviceId === event.deviceId &&
    i.status !== "RESOLVED"
  );

  if (existing) {
    existing.lastTriggeredAt = now();
    existing.occurrences = (existing.occurrences || 1) + 1;
    existing.eventIds = [...new Set([...(existing.eventIds || []), event.id])];
    return { incident: existing, isNew: false };
  }

  const incident = {
    id: "INC-" + randomUUID().slice(0, 8).toUpperCase(),
    ruleId: rule.id,
    ruleName: rule.name,
    deviceId: event.deviceId,
    title: message,
    severity: "HIGH",
    status: "OPEN",
    createdAt: now(),
    lastTriggeredAt: now(),
    occurrences: 1,
    eventIds: [event.id]
  };

  db.incidents.unshift(incident);
  return { incident, isNew: true };
}

function createOfflineIncident(device) {
  const existing = db.incidents.find(i =>
    i.deviceId === device.id &&
    i.type === "DEVICE_OFFLINE" &&
    i.status !== "RESOLVED"
  );

  if (existing) return null;

  const incident = {
    id: "INC-" + randomUUID().slice(0, 8).toUpperCase(),
    ruleId: "SYSTEM-OFFLINE",
    ruleName: "Device offline detection",
    type: "DEVICE_OFFLINE",
    deviceId: device.id,
    title: `${device.name} is offline`,
    severity: "HIGH",
    status: "OPEN",
    createdAt: now(),
    lastTriggeredAt: now(),
    occurrences: 1,
    eventIds: []
  };

  db.incidents.unshift(incident);
  return incident;
}

function resolveOfflineIncident(device) {
  const resolved = [];

  for (const incident of db.incidents) {
    if (
      incident.deviceId === device.id &&
      incident.type === "DEVICE_OFFLINE" &&
      incident.status !== "RESOLVED"
    ) {
      incident.status = "RESOLVED";
      incident.updatedAt = now();
      incident.resolvedAt = now();
      resolved.push(incident);
    }
  }

  return resolved;
}

function evaluate(event) {
  const changes = [];

  for (const rule of db.rules.filter(r => r.enabled)) {
    let match = false;

    if (rule.type === "temperature" && event.type === "temperature") {
      const value = Number(event.payload?.value);
      const threshold = Number(rule.threshold);

      if (Number.isFinite(value) && Number.isFinite(threshold)) {
        if (rule.operator === ">") match = value > threshold;
        else if (rule.operator === "<") match = value < threshold;
        else if (rule.operator === ">=") match = value >= threshold;
        else if (rule.operator === "<=") match = value <= threshold;
        else if (rule.operator === "===") match = value === threshold;
      }
    }

    if (rule.type === "device_error" && event.type === "device_error")
      match = true;

    if (rule.type === "event_type" && event.type === String(rule.threshold))
      match = true;

    if (match) {
      changes.push(incidentFor(
        rule,
        event,
        `${rule.name}: ${event.type} from ${event.deviceId}`
      ));
    }
  }

  return changes;
}

function publishIncidentChange(change) {
  const { incident, isNew } = change;

  emit(isNew ? "incident:new" : "incident:updated", incident);

  if (isNew) {
    notify("incident:new", "New incident", incident.title, {
      deviceId: incident.deviceId,
      incidentId: incident.id
    });
  }
}

async function ingestEvent(body) {
  const validationError = validateEvent(body);

  if (validationError)
    return { status: 400, body: { error: validationError } };

  const device = db.devices.find(d => d.id === String(body.deviceId));

  if (!device)
    return { status: 404, body: { error: "Unknown device. Register it first." } };

  const id = String(body.id || randomUUID());

  if (db.processedIds.includes(id)) {
    return {
      status: 200,
      body: { accepted: true, duplicate: true, eventId: id }
    };
  }

  const snapshot = structuredClone(db);

  try {
    const eventTime = Date.parse(body.timestamp);

    const event = {
      id,
      deviceId: device.id,
      type: String(body.type),
      timestamp: new Date(eventTime).toISOString(),
      receivedAt: now(),
      payload: body.payload
    };

    const previousEventTime = Date.parse(
      device.lastEventTimestamp || "1970-01-01T00:00:00.000Z"
    );

    const isLatestEvent = eventTime >= previousEventTime;
    const resolvedIncidents = [];

    device.lastSeen = event.receivedAt;

    if (isLatestEvent) {
      const wasOffline = device.status === "OFFLINE";

      device.lastEventTimestamp = event.timestamp;
      device.status = "ONLINE";

      if (wasOffline) {
        resolvedIncidents.push(...resolveOfflineIncident(device));
      }
    }

    event.outOfOrder = !isLatestEvent;

    db.processedIds.push(id);

    if (db.processedIds.length > MAX_PROCESSED_IDS) {
      db.processedIds = db.processedIds.slice(-MAX_PROCESSED_IDS);
    }

    db.events.unshift(event);
    db.events = db.events.slice(0, MAX_EVENTS);

    const incidentChanges = evaluate(event);

    // Save the event, device state and incidents before broadcasting.
    await persist();

    for (const incident of resolvedIncidents)
      emit("incident:updated", incident);

    for (const change of incidentChanges)
      publishIncidentChange(change);

    emit("event:new", event);
    emit("device:updated", device);

    if (isLatestEvent && device.status === "ONLINE")
      emit("device:online", device);

    return {
      status: 201,
      body: {
        accepted: true,
        duplicate: false,
        outOfOrder: !isLatestEvent,
        eventId: id
      }
    };
  } catch (error) {
    restore(snapshot);
    throw error;
  }
}

let cleaning = false;

async function cleanDeviceStatus() {
  if (cleaning || !db) return;
  cleaning = true;

  const snapshot = structuredClone(db);
  const changedDevices = [];
  const newIncidents = [];
  const resolvedIncidents = [];

  try {
    for (const device of db.devices) {
      const lastSeen = Date.parse(device.lastSeen || "");
      const stale = !Number.isFinite(lastSeen) ||
        Date.now() - lastSeen > OFFLINE_TIMEOUT;

      const nextStatus = stale ? "OFFLINE" : "ONLINE";

      if (device.status === nextStatus) continue;

      device.status = nextStatus;
      changedDevices.push(device);

      if (stale) {
        const incident = createOfflineIncident(device);
        if (incident) newIncidents.push(incident);
      } else {
        resolvedIncidents.push(...resolveOfflineIncident(device));
      }
    }

    if (!changedDevices.length) return;

    await persist();

    for (const device of changedDevices) {
      emit("device:updated", device);

      if (device.status === "OFFLINE") {
        emit("device:offline", device);
        notify(
          "device:offline",
          "Device offline",
          `${device.name} (${device.id}) is not responding.`,
          { deviceId: device.id }
        );
      } else {
        emit("device:online", device);
        notify(
          "device:online",
          "Device reconnected",
          `${device.name} (${device.id}) is back online.`,
          { deviceId: device.id }
        );
      }
    }

    for (const incident of newIncidents) {
      emit("incident:new", incident);
      notify("incident:new", "New offline incident", incident.title, {
        deviceId: incident.deviceId,
        incidentId: incident.id
      });
    }

    for (const incident of resolvedIncidents)
      emit("incident:updated", incident);
  } catch (error) {
    restore(snapshot);
    console.error("Could not persist device status changes:", error);
  } finally {
    cleaning = false;
  }
}

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    timestamp: now(),
    uptime: process.uptime(),
    devices: db.devices.length,
    events: db.events.length,
    incidents: db.incidents.length,
    bufferedEvents: Object.values(db.deviceQueues)
      .reduce((n, q) => n + q.length, 0)
  });
});

app.get("/api/dashboard", (_req, res) => {
  res.json({
    devices: db.devices,
    events: db.events.slice(0, 100),
    incidents: db.incidents,
    rules: db.rules,
    stats: {
      totalDevices: db.devices.length,
      online: db.devices.filter(d => d.status === "ONLINE").length,
      offline: db.devices.filter(d => d.status === "OFFLINE").length,
      openIncidents: db.incidents.filter(i => i.status !== "RESOLVED").length,
      eventsToday: db.events.filter(e =>
        new Date(e.receivedAt).toDateString() === new Date().toDateString()
      ).length
    }
  });
});

app.post("/api/devices", route(async (req, res) => {
  const { id, name, location } = req.body || {};

  if (
    typeof id !== "string" || !id.trim() ||
    typeof name !== "string" || !name.trim() ||
    typeof location !== "string" || !location.trim()
  ) {
    return res.status(400).json({
      error: "Valid id, name and location are required"
    });
  }

  if (db.devices.some(d => d.id === id.trim())) {
    return res.status(409).json({ error: "Device ID already exists" });
  }

  const snapshot = structuredClone(db);

  const device = {
    id: id.trim(),
    name: name.trim(),
    location: location.trim(),
    lastSeen: now(),
    lastEventTimestamp: null,
    status: "ONLINE"
  };

  db.devices.push(device);

  try {
    await persist();
  } catch (error) {
    restore(snapshot);
    throw error;
  }

  emit("device:updated", device);
  res.status(201).json(device);
}));

app.post("/api/events", route(async (req, res) => {
  try {
    const result = await ingestEvent(req.body);
    res.status(result.status).json(result.body);
  } catch (error) {
    console.error("Event processing failed:", error);
    res.status(500).json({
      error: "Event processing failed; retry using the same event ID."
    });
  }
}));

app.post("/api/rules", route(async (req, res) => {
  const { name, type, operator, threshold } = req.body || {};

  const allowedTypes = ["temperature", "device_error", "event_type"];

  if (
    typeof name !== "string" || !name.trim() ||
    !allowedTypes.includes(type) ||
    threshold === undefined || threshold === ""
  ) {
    return res.status(400).json({
      error: "Valid name, type and threshold are required"
    });
  }

  const snapshot = structuredClone(db);

  const rule = {
    id: "RULE-" + randomUUID().slice(0, 8).toUpperCase(),
    name: name.trim(),
    type,
    operator: operator || ">",
    threshold,
    enabled: true
  };

  db.rules.push(rule);

  try {
    await persist();
  } catch (error) {
    restore(snapshot);
    throw error;
  }

  emit("rules:updated", db.rules);
  res.status(201).json(rule);
}));

app.patch("/api/rules/:id", route(async (req, res) => {
  const rule = db.rules.find(r => r.id === req.params.id);

  if (!rule)
    return res.status(404).json({ error: "Rule not found" });

  if (typeof req.body.enabled !== "boolean")
    return res.status(400).json({ error: "enabled must be a boolean" });

  const snapshot = structuredClone(db);
  rule.enabled = req.body.enabled;

  try {
    await persist();
  } catch (error) {
    restore(snapshot);
    throw error;
  }

  emit("rules:updated", db.rules);
  res.json(rule);
}));

app.patch("/api/incidents/:id", route(async (req, res) => {
  const incident = db.incidents.find(i => i.id === req.params.id);

  if (!incident)
    return res.status(404).json({ error: "Incident not found" });

  const allowed = ["OPEN", "ACKNOWLEDGED", "RESOLVED"];

  if (!allowed.includes(req.body.status))
    return res.status(400).json({ error: "Invalid incident status" });

  const snapshot = structuredClone(db);

  incident.status = req.body.status;
  incident.updatedAt = now();

  if (incident.status === "ACKNOWLEDGED")
    incident.acknowledgedAt = now();

  if (incident.status === "RESOLVED")
    incident.resolvedAt = now();

  try {
    await persist();
  } catch (error) {
    restore(snapshot);
    throw error;
  }

  emit("incident:updated", incident);
  res.json(incident);
}));

app.post("/api/simulator/event", route(async (req, res) => {
  const { deviceId, type = "temperature", value = 25 } = req.body || {};

  const event = {
    id: randomUUID(),
    deviceId,
    type,
    timestamp: now(),
    payload: type === "temperature"
      ? { value: Number(value), unit: "C" }
      : { message: "Simulated device error" }
  };

  try {
    const result = await ingestEvent(event);
    res.status(result.status).json({ ...result.body, event });
  } catch (error) {
    console.error("Simulator failed:", error);
    res.status(500).json({
      error: "Simulator event processing failed"
    });
  }
}));

app.post("/api/simulator/offline/:id", route(async (req, res) => {
  const device = db.devices.find(d => d.id === req.params.id);

  if (!device)
    return res.status(404).json({ error: "Device not found" });

  const snapshot = structuredClone(db);

  device.lastSeen = new Date(Date.now() - OFFLINE_TIMEOUT - 1000).toISOString();
  device.status = "OFFLINE";

  const incident = createOfflineIncident(device);

  try {
    await persist();
  } catch (error) {
    restore(snapshot);
    throw error;
  }

  emit("device:updated", device);
  emit("device:offline", device);

  notify(
    "device:offline",
    "Device offline",
    `${device.name} (${device.id}) was manually disconnected.`,
    { deviceId: device.id }
  );

  if (incident) {
    emit("incident:new", incident);
    notify("incident:new", "New offline incident", incident.title, {
      deviceId: device.id,
      incidentId: incident.id
    });
  }

  res.json(device);
}));

app.post("/api/simulator/buffer/:id", route(async (req, res) => {
  const device = db.devices.find(d => d.id === req.params.id);

  if (!device)
    return res.status(404).json({ error: "Device not found" });

  const { type = "temperature", value = 25 } = req.body || {};

  if (
    typeof type !== "string" || !type.trim() ||
    (type === "temperature" && !Number.isFinite(Number(value)))
  ) {
    return res.status(400).json({ error: "Invalid buffered event" });
  }

  const snapshot = structuredClone(db);
  const queue = db.deviceQueues[device.id] ||= [];

  if (queue.length >= MAX_BUFFERED_EVENTS)
    return res.status(429).json({ error: "Device event buffer is full" });

  const event = {
    id: randomUUID(),
    deviceId: device.id,
    type,
    timestamp: now(),
    payload: type === "temperature"
      ? { value: Number(value), unit: "C" }
      : { message: "Buffered device error" }
  };

  queue.push(event);

  try {
    await persist();
  } catch (error) {
    restore(snapshot);
    throw error;
  }

  emit("buffer:updated", {
    deviceId: device.id,
    bufferedCount: queue.length
  });

  res.status(201).json({
    buffered: true,
    deviceId: device.id,
    bufferedCount: queue.length,
    event
  });
}));

app.post("/api/simulator/replay/:id", route(async (req, res) => {
  const device = db.devices.find(d => d.id === req.params.id);

  if (!device)
    return res.status(404).json({ error: "Device not found" });

  const queue = db.deviceQueues[device.id] ||= [];
  let replayed = 0;
  let failed = null;

  while (queue.length) {
    const event = queue[0];

    try {
      const result = await ingestEvent(event);

      if (result.status !== 201 && result.status !== 200) {
        failed = result.body?.error || "Replay rejected";
        break;
      }

      const snapshot = structuredClone(db);
      db.deviceQueues[device.id].shift();

      try {
        await persist();
      } catch (error) {
        restore(snapshot);
        failed = `Could not save queue update: ${error.message}`;
        break;
      }

      replayed++;
    } catch (error) {
      failed = error.message;
      break;
    }
  }

  emit("buffer:updated", {
    deviceId: device.id,
    bufferedCount: db.deviceQueues[device.id]?.length || 0
  });

  res.json({
    replayed,
    remaining: db.deviceQueues[device.id]?.length || 0,
    failed
  });
}));

app.get("/api/events/:id", (req, res) => {
  res.json(db.events.filter(e =>
    e.id === req.params.id || e.deviceId === req.params.id
  ));
});

app.get("/api/devices/:id/buffer", (req, res) => {
  const device = db.devices.find(d => d.id === req.params.id);

  if (!device)
    return res.status(404).json({ error: "Device not found" });

  const events = db.deviceQueues[device.id] || [];

  res.json({
    deviceId: device.id,
    bufferedCount: events.length,
    events
  });
});

app.use((err, req, res, next) => {
  console.error("API Error:", err);

  if (res.headersSent) return next(err);

  res.status(err.status || 500).json({
    error: err.status === 413
      ? "Request payload too large"
      : "Internal server error"
  });
});

let offlineTimer;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log(`${signal} received. Shutting down...`);

  clearInterval(offlineTimer);

  try {
    await writeQueue;
    await save(db);
  } catch (error) {
    console.error("Final persistence failed:", error);
    process.exitCode = 1;
  }

  httpServer.close(async () => {
    io.close();

    try {
      await closeStore();
    } catch (error) {
      console.error("Database shutdown error:", error);
      process.exitCode = 1;
    }

    process.exit(process.exitCode || 0);
  });

  setTimeout(() => {
    console.error("Shutdown timeout. Forcing exit.");
    process.exit(1);
  }, 10000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

async function startServer() {
  try {
    db = await initStore();

    console.log("OpsPulse database initialized.");
    console.log(`Devices loaded: ${db.devices.length}`);
    console.log(`Events loaded: ${db.events.length}`);

    offlineTimer = setInterval(() => {
      cleanDeviceStatus().catch(error =>
        console.error("Offline monitoring error:", error)
      );
    }, 5000);

    offlineTimer.unref?.();

    httpServer.listen(PORT, () => {
      console.log(`OpsPulse API running at http://127.0.0.1:${PORT}`);
      console.log(`Offline timeout: ${OFFLINE_TIMEOUT}ms`);
    });
  } catch (error) {
    console.error("Could not start OpsPulse:", error);
    await closeStore().catch(() => {});
    process.exit(1);
  }
}

startServer();
