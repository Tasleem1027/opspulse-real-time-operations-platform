import React, { useEffect, useState } from "react";
import { io } from "socket.io-client";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const API = `${API_BASE}/api`;
async function request(path, options = {}) {
  const response = await fetch(API + path, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

const fmt = value => value ? new Date(value).toLocaleString() : "—";

export default function App() {
  const [data, setData] = useState({ devices: [], events: [], incidents: [], rules: [], stats: {} });
  const [tab, setTab] = useState("Overview");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [deviceForm, setDeviceForm] = useState({ id: "", name: "", location: "" });
  const [ruleForm, setRuleForm] = useState({ name: "", type: "temperature", operator: ">", threshold: "40" });
  const [sim, setSim] = useState({ deviceId: "DEV-001", type: "temperature", value: "45" });
  const [filter, setFilter] = useState("ALL");
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [bufferCounts, setBufferCounts] = useState({});

  async function refresh() {
    try { setData(await request("/dashboard")); }
    catch (error) { setNotice(error.message); }
  }

  function addNotification(item) {
    setNotifications(previous => [
      { ...item, id: item.id || `${Date.now()}-${Math.random()}` },
      ...previous
    ].slice(0, 30));
    setUnreadCount(count => count + 1);
  }

  useEffect(() => {
    refresh();
  const socket = io(API_BASE || undefined);
    socket.on("event:new", refresh);
    socket.on("device:updated", refresh);
    socket.on("incident:new", refresh);
    socket.on("incident:updated", refresh);
    socket.on("rules:updated", refresh);
    socket.on("buffer:updated", item => {
      setBufferCounts(previous => ({ ...previous, [item.deviceId]: item.bufferedCount }));
    });
    socket.on("notification:new", addNotification);
    return () => socket.disconnect();
  }, []);

  async function act(fn, message) {
    setBusy(true);
    try {
      await fn();
      await refresh();
      if (message) setNotice(message);
      setTimeout(() => setNotice(""), 3500);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  const incidents = data.incidents.filter(i => filter === "ALL" || i.status === filter);
  const nav = ["Overview", "Devices", "Live Events", "Incidents", "Rules", "Simulator"];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="brandIcon">◎</span><div>OpsPulse<small>REAL-TIME OPERATIONS</small></div></div>
        <div className="navLabel">WORKSPACE</div>
        {nav.map(name => (
          <button key={name} className={tab === name ? "nav active" : "nav"} onClick={() => setTab(name)}>
            <span>{({ Overview: "▦", Devices: "▣", "Live Events": "⌁", Incidents: "⚑", Rules: "⚙", Simulator: "▶" })[name]}</span>
            {name}
            {name === "Incidents" && data.stats.openIncidents > 0 && <b>{data.stats.openIncidents}</b>}
          </button>
        ))}
        <div className="sideBottom"><span className="pulse"></span> System operational<small>Local development · No Docker</small></div>
      </aside>

      <main className="main">
        <header>
          <div>
            <div className="eyebrow">OPERATIONS CENTER / {tab.toUpperCase()}</div>
            <h1>{tab === "Overview" ? "Good day, Operator" : tab}</h1>
            <p className="sub">{tab === "Overview" ? "Monitor your device fleet and respond to events in real time." : "Manage your connected device fleet and operational activity."}</p>
          </div>
          <div className="headerRight">
            <span className="live"><i /> LIVE UPDATES</span>
            <button className="iconBtn notificationButton" onClick={() => {
              setShowNotifications(value => !value);
              setUnreadCount(0);
            }} title="Notifications">
              ♢
              {unreadCount > 0 && <span className="notificationBadge">{unreadCount > 99 ? "99+" : unreadCount}</span>}
            </button>
            <button className="iconBtn" onClick={refresh}>↻</button>
          </div>
        </header>

        {showNotifications && (
          <section className="panel notificationPanel">
            <div className="panelHead">
              <div><h2>Notifications</h2><p>Live device and incident alerts</p></div>
              <button className="textBtn" onClick={() => setNotifications([])}>Clear all</button>
            </div>
            {notifications.length === 0 ? <Empty text="No notifications yet" /> : (
              <div className="miniList">
                {notifications.map(item => (
                  <div className="miniIncident" key={item.id}>
                    <span className="severity">!</span>
                    <div><strong>{item.title}</strong><small>{item.message} · {fmt(item.createdAt)}</small></div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {notice && <div className="notice">{notice}</div>}

        {tab === "Overview" && <>
          <section className="stats">
            {[["Total devices", data.stats.totalDevices ?? 0, "▣"], ["Online", data.stats.online ?? 0, "●"], ["Offline", data.stats.offline ?? 0, "◌"], ["Open incidents", data.stats.openIncidents ?? 0, "⚑"]].map(([label, value, icon], index) => (
              <div className="stat" key={label}>
                <div className="statTop"><span>{label}</span><span className={"statIcon s" + index}>{icon}</span></div>
                <strong>{value}</strong>
                <small>{index === 1 ? "Currently reporting" : index === 2 ? "Need attention" : index === 3 ? "Awaiting action" : "Registered in platform"}</small>
              </div>
            ))}
          </section>
          <div className="twoCol">
            <section className="panel">
              <div className="panelHead"><div><h2>Device fleet</h2><p>Current connectivity status</p></div><button className="textBtn" onClick={() => setTab("Devices")}>View all →</button></div>
              <DeviceTable devices={data.devices.slice(0, 5)} />
            </section>
            <section className="panel">
              <div className="panelHead"><div><h2>Recent incidents</h2><p>Latest rule matches</p></div><button className="textBtn" onClick={() => setTab("Incidents")}>View all →</button></div>
              <IncidentList items={data.incidents.slice(0, 5)} />
            </section>
          </div>
          <section className="panel">
            <div className="panelHead"><div><h2>Recent event stream</h2><p>Latest events received by the platform</p></div><span className="live"><i /> STREAMING</span></div>
            <EventTable events={data.events.slice(0, 6)} />
          </section>
        </>}

        {tab === "Devices" && <section className="panel">
          <div className="panelHead"><div><h2>Registered devices</h2><p>Device identity, location and last activity</p></div></div>
          <form className="inlineForm" onSubmit={event => {
            event.preventDefault();
            act(() => request("/devices", { method: "POST", body: JSON.stringify(deviceForm) })
              .then(() => setDeviceForm({ id: "", name: "", location: "" })), "Device registered");
          }}>
            <input placeholder="Device ID" required value={deviceForm.id} onChange={e => setDeviceForm({ ...deviceForm, id: e.target.value })} />
            <input placeholder="Device name" required value={deviceForm.name} onChange={e => setDeviceForm({ ...deviceForm, name: e.target.value })} />
            <input placeholder="Location" required value={deviceForm.location} onChange={e => setDeviceForm({ ...deviceForm, location: e.target.value })} />
            <button className="primary" disabled={busy}>+ Register</button>
          </form>
          <DeviceTable devices={data.devices} />
        </section>}

        {tab === "Live Events" && <section className="panel">
          <div className="panelHead"><div><h2>Incoming events</h2><p>Newest first · updates automatically</p></div><span className="live"><i /> LIVE</span></div>
          <EventTable events={data.events} />
        </section>}

        {tab === "Incidents" && <section className="panel">
          <div className="panelHead"><div><h2>Incident queue</h2><p>Review, acknowledge and resolve triggered incidents</p></div>
            <select value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="ALL">All statuses</option><option>OPEN</option><option>ACKNOWLEDGED</option><option>RESOLVED</option>
            </select>
          </div>
          <div className="incidentRows">
            {incidents.map(incident => (
              <div className="incidentRow" key={incident.id}>
                <div className="severity">!</div>
                <div className="incidentInfo"><strong>{incident.title}</strong><small>{incident.id} · {incident.deviceId} · {fmt(incident.createdAt)} · {incident.occurrences} occurrence(s)</small></div>
                <span className={"status " + incident.status.toLowerCase()}>{incident.status}</span>
                <div className="actions">
                  {incident.status === "OPEN" && <button onClick={() => act(() => request("/incidents/" + incident.id, { method: "PATCH", body: JSON.stringify({ status: "ACKNOWLEDGED" }) }), "Incident acknowledged")}>Acknowledge</button>}
                  {incident.status !== "RESOLVED" && <button onClick={() => act(() => request("/incidents/" + incident.id, { method: "PATCH", body: JSON.stringify({ status: "RESOLVED" }) }), "Incident resolved")}>Resolve</button>}
                </div>
              </div>
            ))}
            {!incidents.length && <Empty text="No incidents match this filter" />}
          </div>
        </section>}

        {tab === "Rules" && <section className="panel">
          <div className="panelHead"><div><h2>Detection rules</h2><p>Rules are evaluated as events arrive</p></div></div>
          <form className="ruleForm" onSubmit={event => {
            event.preventDefault();
            act(() => request("/rules", { method: "POST", body: JSON.stringify({
              ...ruleForm, threshold: ruleForm.type === "temperature" ? Number(ruleForm.threshold) : ruleForm.threshold
            }) }).then(() => setRuleForm({ name: "", type: "temperature", operator: ">", threshold: "40" })), "Rule created");
          }}>
            <input required placeholder="Rule name" value={ruleForm.name} onChange={e => setRuleForm({ ...ruleForm, name: e.target.value })} />
            <select value={ruleForm.type} onChange={e => setRuleForm({ ...ruleForm, type: e.target.value, threshold: e.target.value === "temperature" ? "40" : "true" })}>
              <option value="temperature">Temperature</option><option value="device_error">Device error</option><option value="event_type">Event type</option>
            </select>
            {ruleForm.type === "temperature" && <select value={ruleForm.operator} onChange={e => setRuleForm({ ...ruleForm, operator: e.target.value })}>
              <option value=">">Greater than</option><option value="<">Less than</option><option value=">=">Greater than or equal</option><option value="<=">Less than or equal</option>
            </select>}
            <input required placeholder="Threshold / event type" value={ruleForm.threshold} onChange={e => setRuleForm({ ...ruleForm, threshold: e.target.value })} />
            <button className="primary" disabled={busy}>Create rule</button>
          </form>
          <div className="ruleList">
            {data.rules.map(rule => (
              <div className="ruleRow" key={rule.id}>
                <div className="ruleGlyph">⚙</div>
                <div className="incidentInfo"><strong>{rule.name}</strong><small>{rule.id} · {rule.type} {rule.operator} {String(rule.threshold)}</small></div>
                <label className="toggle"><input type="checkbox" checked={rule.enabled} onChange={e => act(() => request("/rules/" + rule.id, { method: "PATCH", body: JSON.stringify({ enabled: e.target.checked }) }), "Rule updated")} /><span /></label>
                <span className={"status " + (rule.enabled ? "online" : "offline")}>{rule.enabled ? "ENABLED" : "DISABLED"}</span>
              </div>
            ))}
          </div>
        </section>}

        {tab === "Simulator" && <section className="panel simulator">
          <div className="panelHead"><div><h2>Device simulator</h2><p>Generate sample telemetry and test failure scenarios</p></div><span className="tag">BUILT-IN TOOL</span></div>
          <div className="simCard">
            <h3>Send a device event</h3><p>Events are ingested, stored and evaluated against enabled rules.</p>
            <label>Device<select value={sim.deviceId} onChange={e => setSim({ ...sim, deviceId: e.target.value })}>
              {data.devices.map(device => <option value={device.id} key={device.id}>{device.id} — {device.name}</option>)}
            </select></label>
            <label>Event type<select value={sim.type} onChange={e => setSim({ ...sim, type: e.target.value })}>
              <option value="temperature">Temperature reading</option><option value="device_error">Device error</option>
            </select></label>
            {sim.type === "temperature" && <label>Temperature (°C)<input type="number" value={sim.value} onChange={e => setSim({ ...sim, value: e.target.value })} /></label>}
            <button className="primary" disabled={busy || !data.devices.length} onClick={() => act(() => request("/simulator/event", { method: "POST", body: JSON.stringify(sim) }), "Event sent successfully")}>▶ Send test event</button>
          </div>

          <div className="simCard warningCard">
            <h3>Simulate disconnection</h3><p>Force a device offline and generate an offline incident.</p>
            <div className="simActions">{data.devices.map(device => <button key={device.id} disabled={busy} onClick={() => act(() => request("/simulator/offline/" + device.id, { method: "POST" }), "Device marked offline")}>{device.id} · Set offline</button>)}</div>
          </div>

          <div className="simCard">
            <h3>Offline event buffering and replay</h3>
            <p>Queue events on the server and replay them in order after reconnection.</p>
            {data.devices.map(device => (
              <div className="ruleRow bufferRow" key={device.id}>
                <div className="incidentInfo"><strong>{device.name}</strong><small>{device.id} · {device.status} · Buffered: {bufferCounts[device.id] ?? "—"}</small></div>
                <button disabled={busy} onClick={() => act(() => request("/simulator/buffer/" + device.id, {
                  method: "POST", body: JSON.stringify({ type: "temperature", value: 25 + Math.floor(Math.random() * 25) })
                }).then(result => setBufferCounts(previous => ({ ...previous, [device.id]: result.bufferedCount }))), "Event added to persistent buffer")}>+ Buffer event</button>
                <button disabled={busy} onClick={() => act(() => request("/simulator/replay/" + device.id, { method: "POST" }).then(result => {
                  setBufferCounts(previous => ({ ...previous, [device.id]: result.remaining }));
                  setNotice(`Replayed ${result.replayed}; remaining ${result.remaining}${result.failed ? `; error: ${result.failed}` : ""}`);
                }), "Replay request completed")}>↻ Replay</button>
              </div>
            ))}
          </div>
          <div className="infoBox"><strong>Try this test:</strong> Set DEV-001 offline, buffer a few events, then send a fresh event to reconnect it. Replay the queue and check that the events appear in Live Events.</div>
        </section>}

        <footer>OpsPulse · Appscrip FDE assignment prototype <span>API <a href={`${API}/health`} target="_blank" rel="noreferrer">health check ↗</a></span></footer>
      </main>
    </div>
  );
}

function DeviceTable({ devices }) {
  return <div className="tableWrap"><table><thead><tr><th>DEVICE</th><th>LOCATION</th><th>STATUS</th><th>LAST SEEN</th></tr></thead>
    <tbody>{devices.map(device => <tr key={device.id}><td><strong>{device.name}</strong><small>{device.id}</small></td><td>{device.location}</td><td><span className={"status " + device.status.toLowerCase()}>{device.status}</span></td><td>{fmt(device.lastSeen)}</td></tr>)}</tbody>
  </table>{!devices.length && <Empty text="No devices registered" />}</div>;
}

function EventTable({ events }) {
  return <div className="tableWrap"><table><thead><tr><th>EVENT</th><th>DEVICE</th><th>EVENT TIME</th><th>PAYLOAD</th></tr></thead>
    <tbody>{events.map(event => <tr key={event.id}><td><strong>{event.type}</strong><small>{event.id.slice(0, 14)}</small></td><td>{event.deviceId}</td><td>{fmt(event.timestamp)}</td><td><code>{JSON.stringify(event.payload)}</code></td></tr>)}</tbody>
  </table>{!events.length && <Empty text="Waiting for incoming events. Use Simulator to send one." />}</div>;
}

function IncidentList({ items }) {
  return <div className="miniList">{items.map(item => <div className="miniIncident" key={item.id}>
    <span className="severity">!</span><div><strong>{item.title}</strong><small>{item.deviceId} · {fmt(item.createdAt)}</small></div>
    <span className={"status " + item.status.toLowerCase()}>{item.status}</span>
  </div>)}{!items.length && <Empty text="No incidents yet" />}</div>;
}

function Empty({ text }) {
  return <div className="empty">{text}</div>;
}
