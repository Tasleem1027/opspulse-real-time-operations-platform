import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(DIR, "data.json");

const createInitialData = () => ({
  devices: [
    {
      id: "DEV-001",
      name: "Cold Storage Sensor",
      location: "Bengaluru Warehouse",
      lastSeen: new Date().toISOString(),
      status: "ONLINE"
    },
    {
      id: "DEV-002",
      name: "Generator Monitor",
      location: "Mysuru Facility",
      lastSeen: new Date().toISOString(),
      status: "ONLINE"
    },
    {
      id: "DEV-003",
      name: "Water Quality Sensor",
      location: "Chennai Plant",
      lastSeen: new Date(Date.now() - 180000).toISOString(),
      status: "OFFLINE"
    }
  ],
  events: [],
  rules: [
    { id: "RULE-001", name: "High temperature", type: "temperature", operator: ">", threshold: 40, enabled: true },
    { id: "RULE-002", name: "Device error", type: "device_error", operator: "equals", threshold: "true", enabled: true }
  ],
  incidents: [],
  processedIds: [],
  deviceQueues: {}
});

function atomicWrite(data) {
  const tempFile = `${DATA}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tempFile, JSON.stringify(data, null, 2));
    fs.renameSync(tempFile, DATA);
  } catch (error) {
    if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
    throw error;
  }
}

export function load() {
  if (!fs.existsSync(DATA)) {
    const initial = createInitialData();
    atomicWrite(initial);
    return initial;
  }

  try {
    const data = JSON.parse(fs.readFileSync(DATA, "utf8"));
    for (const key of ["devices", "events", "rules", "incidents", "processedIds"]) {
      if (!Array.isArray(data[key])) throw new Error(`Invalid database structure: ${key}`);
    }
    if (!data.deviceQueues || typeof data.deviceQueues !== "object" || Array.isArray(data.deviceQueues)) {
      data.deviceQueues = {};
    }
    return data;
  } catch (error) {
    const backup = `${DATA}.corrupt-${Date.now()}`;
    fs.renameSync(DATA, backup);
    throw new Error(`Database could not be loaded. Original preserved at ${backup}. ${error.message}`);
  }
}

export function save(db) {
  atomicWrite(db);
}
