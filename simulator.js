// Persistent server-side buffer/replay simulator.
// Run: node simulator.js [DEVICE_ID]
const API = "http://127.0.0.1:4000/api";
const deviceId = process.argv[2] || "DEV-001";
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function request(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}

async function sendEvent(value) {
  return request("/events", {
    method: "POST",
    body: JSON.stringify({
      id: `SIM-${deviceId}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      deviceId,
      type: "temperature",
      timestamp: new Date().toISOString(),
      payload: { value, unit: "C" }
    })
  });
}

async function main() {
  console.log(`Starting simulator for ${deviceId}`);
  await request("/health");

  for (let i = 1; i <= 4; i++) {
    console.log("Sent:", await sendEvent(25 + i));
    await sleep(700);
  }

  await request(`/simulator/offline/${encodeURIComponent(deviceId)}`, { method: "POST" });
  console.log("Device marked offline.");

  for (let i = 1; i <= 4; i++) {
    const result = await request(`/simulator/buffer/${encodeURIComponent(deviceId)}`, {
      method: "POST",
      body: JSON.stringify({ type: "temperature", value: 40 + i })
    });
    console.log(`Buffered ${result.bufferedCount} event(s).`);
    await sleep(700);
  }

  console.log("Reconnecting device...");
  console.log("Reconnect event:", await sendEvent(28));

  const replay = await request(`/simulator/replay/${encodeURIComponent(deviceId)}`, {
    method: "POST"
  });
  console.log("Replay result:", replay);
  if (replay.remaining) {
    console.log("Some events remain queued. Run the replay endpoint again to retry.");
  } else {
    console.log("All buffered events replayed.");
  }
}

main().catch(error => {
  console.error("Simulator failed:", error.message);
  process.exitCode = 1;
});
