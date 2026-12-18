
import pg from "pg";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing. Add it to your environment.");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error);
});

const now = () => new Date().toISOString();

function parseJson(value, fallback = {}) {
  if (value == null) return fallback;

  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }

  return value;
}

function createInitialData() {
  return {
    devices: [
      {
        id: "DEV-001",
        name: "Cold Storage Sensor",
        location: "Bengaluru Warehouse",
        lastSeen: now(),
        lastEventTimestamp: null,
        status: "ONLINE"
      },
      {
        id: "DEV-002",
        name: "Generator Monitor",
        location: "Mysuru Facility",
        lastSeen: now(),
        lastEventTimestamp: null,
        status: "ONLINE"
      },
      {
        id: "DEV-003",
        name: "Water Quality Sensor",
        location: "Chennai Plant",
        lastSeen: new Date(Date.now() - 180000).toISOString(),
        lastEventTimestamp: null,
        status: "OFFLINE"
      }
    ],
    events: [],
    rules: [
      {
        id: "RULE-001",
        name: "High temperature",
        type: "temperature",
        operator: ">",
        threshold: 40,
        enabled: true
      },
      {
        id: "RULE-002",
        name: "Device error",
        type: "device_error",
        operator: "equals",
        threshold: "true",
        enabled: true
      }
    ],
    incidents: [],
    processedIds: [],
    deviceQueues: {}
  };
}

export async function initStore() {
  await pool.query("SELECT 1");
  console.log("Connected to Neon PostgreSQL.");

  const result = await pool.query(
    "SELECT COUNT(*)::int AS count FROM devices"
  );

  if (result.rows[0].count === 0) {
    console.log("Initializing OpsPulse sample data...");
    await save(createInitialData());
  }

  return load();
}

export async function load() {
  const [
    devicesResult,
    eventsResult,
    rulesResult,
    incidentsResult,
    processedResult,
    queuesResult
  ] = await Promise.all([
    pool.query("SELECT * FROM devices ORDER BY created_at ASC"),
    pool.query("SELECT * FROM events ORDER BY received_at DESC LIMIT 1000"),
    pool.query("SELECT * FROM rules ORDER BY created_at ASC"),
    pool.query("SELECT * FROM incidents ORDER BY opened_at DESC"),
    pool.query(
      "SELECT event_id FROM processed_events ORDER BY processed_at DESC LIMIT 50000"
    ),
    pool.query("SELECT device_id, queued_events FROM device_queues")
  ]);

  const devices = devicesResult.rows.map(row => ({
    ...parseJson(row.metadata),
    id: row.id,
    name: row.name,
    location: row.location,
    status: row.status,
    lastSeen: row.last_seen
      ? new Date(row.last_seen).toISOString()
      : null
  }));

  const events = eventsResult.rows.map(row => ({
    id: row.id,
    deviceId: row.device_id,
    type: row.event_type,
    timestamp: row.event_timestamp
      ? new Date(row.event_timestamp).toISOString()
      : null,
    receivedAt: new Date(row.received_at).toISOString(),
    payload: parseJson(row.payload),
    outOfOrder: row.out_of_order
  }));

  const rules = rulesResult.rows.map(row => ({
    id: row.id,
    name: row.name,
    type: row.type,
    operator: row.operator,
    threshold: parseJson(row.threshold, null),
    enabled: row.enabled
  }));

  const incidents = incidentsResult.rows.map(row => ({
    ...parseJson(row.details),
    id: row.id,
    deviceId: row.device_id,
    ruleId: row.rule_id,
    eventId: row.event_id,
    title: row.title,
    description: row.description,
    severity: row.severity,
    status: row.status,
    createdAt: new Date(row.opened_at).toISOString(),
    acknowledgedAt: row.acknowledged_at
      ? new Date(row.acknowledged_at).toISOString()
      : null,
    resolvedAt: row.resolved_at
      ? new Date(row.resolved_at).toISOString()
      : null
  }));

  const deviceQueues = {};

  for (const row of queuesResult.rows) {
    deviceQueues[row.device_id] = parseJson(row.queued_events, []);
  }

  return {
    devices,
    events,
    rules,
    incidents,
    processedIds: processedResult.rows.map(row => row.event_id),
    deviceQueues
  };
}

export async function save(db) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    for (const device of db.devices) {
      const metadata = { ...device };

      delete metadata.id;
      delete metadata.name;
      delete metadata.location;
      delete metadata.status;
      delete metadata.lastSeen;

      await client.query(
        `INSERT INTO devices
          (id, name, location, status, last_seen, metadata, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           location = EXCLUDED.location,
           status = EXCLUDED.status,
           last_seen = EXCLUDED.last_seen,
           metadata = EXCLUDED.metadata,
           updated_at = NOW()`,
        [
          device.id,
          device.name,
          device.location || null,
          device.status || "OFFLINE",
          device.lastSeen || null,
          JSON.stringify(metadata)
        ]
      );
    }

    for (const event of db.events) {
      await client.query(
        `INSERT INTO events
          (id, device_id, event_type, event_timestamp,
           received_at, payload, out_of_order)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          event.id,
          event.deviceId,
          event.type,
          event.timestamp,
          event.receivedAt || now(),
          JSON.stringify(event.payload || {}),
          Boolean(event.outOfOrder)
        ]
      );
    }

    for (const rule of db.rules) {
      await client.query(
        `INSERT INTO rules
          (id, name, type, operator, threshold, enabled)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           type = EXCLUDED.type,
           operator = EXCLUDED.operator,
           threshold = EXCLUDED.threshold,
           enabled = EXCLUDED.enabled`,
        [
          rule.id,
          rule.name,
          rule.type,
          rule.operator || ">",
          JSON.stringify(rule.threshold ?? null),
          rule.enabled !== false
        ]
      );
    }

    for (const incident of db.incidents) {
      const details = { ...incident };

      for (const key of [
        "id", "deviceId", "ruleId", "eventId", "title",
        "description", "severity", "status", "createdAt",
        "acknowledgedAt", "resolvedAt"
      ]) {
        delete details[key];
      }

      await client.query(
        `INSERT INTO incidents
          (id, device_id, rule_id, event_id, title, description,
           severity, status, opened_at, acknowledged_at, resolved_at, details)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           device_id = EXCLUDED.device_id,
           rule_id = EXCLUDED.rule_id,
           event_id = EXCLUDED.event_id,
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           severity = EXCLUDED.severity,
           status = EXCLUDED.status,
           acknowledged_at = EXCLUDED.acknowledged_at,
           resolved_at = EXCLUDED.resolved_at,
           details = EXCLUDED.details`,
        [
          incident.id,
          incident.deviceId || null,
          incident.ruleId || null,
          incident.eventId || null,
          incident.title,
          incident.description || null,
          incident.severity || "warning",
          incident.status || "OPEN",
          incident.createdAt || now(),
          incident.acknowledgedAt || null,
          incident.resolvedAt || null,
          JSON.stringify(details)
        ]
      );
    }

    for (const eventId of db.processedIds) {
      await client.query(
        `INSERT INTO processed_events (event_id)
         VALUES ($1)
         ON CONFLICT (event_id) DO NOTHING`,
        [eventId]
      );
    }

    for (const [deviceId, queue] of Object.entries(db.deviceQueues)) {
      await client.query(
        `INSERT INTO device_queues (device_id, queued_events, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (device_id) DO UPDATE SET
           queued_events = EXCLUDED.queued_events,
           updated_at = NOW()`,
        [deviceId, JSON.stringify(queue)]
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function closeStore() {
  await pool.end();
}
