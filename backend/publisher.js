// Random IoT-like publisher for three ITS locations
// Publishes JSON payloads each second on topic: aqits/measurements
// Fields: locationId, name, lat, lng, quality, aqi, pm25, co, no2, temperature, humidity, trend

const mqtt = require('mqtt');

// Primary target (hardcoded to HiveMQ Cloud). Supports:
// - mqtts://<host>:8883 (TLS over TCP)
// - wss://<host>:8884/mqtt (TLS over WebSocket)
// NOTE: Credentials are hardcoded per request. For production, prefer env vars.
const MQTT_URL = 'mqtts://5505b4c10bd84f149fa523af0a274d2a.s1.eu.hivemq.cloud:8883';
const MQTT_USERNAME = 'puro1';
const MQTT_PASSWORD = 'PuroFuro1';
const MQTT_TOPIC = 'aqits/measurements';
const MQTT_RETAIN = (process.env.MQTT_RETAIN === '1' || process.env.MQTT_RETAIN === 'true');

// Optional secondary target (e.g., publish to a second broker/topic)
const MQTT_URL_2 = process.env.MQTT_URL_2; // e.g., wss://<host>:8884/mqtt
const MQTT_USERNAME_2 = process.env.MQTT_USERNAME_2 || process.env.MQTT2_USERNAME;
const MQTT_PASSWORD_2 = process.env.MQTT_PASSWORD_2 || process.env.MQTT2_PASSWORD;
const MQTT_TOPIC_2 = process.env.MQTT_TOPIC_2 || MQTT_TOPIC;

function makeClient(url, username, password) {
  if (!url) return null;
  const opts = {
    clientId: 'aqits-publisher-' + Math.random().toString(16).slice(2),
    username: username,
    password: password,
    reconnectPeriod: 2000,
  };
  if (url.startsWith('wss')) opts.protocol = 'wss';
  else if (url.startsWith('ws')) opts.protocol = 'ws';
  console.log('[publisher] connecting to', url);
  return mqtt.connect(url, opts);
}

const targets = [];
if (MQTT_URL) targets.push({ url: MQTT_URL, username: MQTT_USERNAME, password: MQTT_PASSWORD, topic: MQTT_TOPIC, label: 'primary' });
if (MQTT_URL_2) targets.push({ url: MQTT_URL_2, username: MQTT_USERNAME_2, password: MQTT_PASSWORD_2, topic: MQTT_TOPIC_2, label: 'secondary' });

if (targets.length === 0) {
  console.error('[publisher] No MQTT_URL (or MQTT_URL_2) provided. Please set environment variables to a cloud broker (e.g., HiveMQ).');
  process.exit(1);
}

const clients = targets.map(t => ({ client: makeClient(t.url, t.username, t.password), topic: t.topic, label: t.label })).filter(c => !!c.client);

clients.forEach(({ client, label, topic }) => {
  client.on('connect', () => {
    console.log(`[publisher:${label}] connected to`, client.options?.href || client.options?.host || 'broker', 'topic:', topic);
  });
  client.on('error', (err) => {
    console.error(`[publisher:${label}] error`, err?.message || err);
  });
});

const LOCATIONS = [
  {
    id: 'main-its',
    name: 'Main ITS',
    lat: -7.2825,
    lng: 112.7942,
    quality: 'green',
  },
  {
    id: 'gerbang-elektro',
    name: 'Gerbang Elektro',
    lat: -7.290356,
    lng: 112.792146,
    quality: 'yellow',
  },
  {
    id: 'bundaran-its',
    name: 'Bundaran ITS',
    lat: -7.27934,
    lng: 112.79064,
    quality: 'red',
  },
];

// Color-specific realistic ranges
const RANGES = {
  green: {
    pm25: { min: 0.0, max: 15.4, step: 1.2 },
    aqi: { min: 5, max: 50, step: 6 },
    co: { min: 0.1, max: 0.6, step: 0.08 }, // ppm
    no2: { min: 5, max: 40, step: 6 }, // ppb
    temperature: { min: 26, max: 31, step: 0.5 }, // °C
    humidity: { min: 55, max: 85, step: 2 }, // %
  },
  yellow: {
    pm25: { min: 55.5, max: 150.4, step: 4 },
    aqi: { min: 80, max: 150, step: 10 },
    co: { min: 0.5, max: 2.0, step: 0.15 },
    no2: { min: 30, max: 120, step: 10 },
    temperature: { min: 27, max: 33, step: 0.6 },
    humidity: { min: 45, max: 75, step: 2 },
  },
  red: {
    pm25: { min: 150.0, max: 250.4, step: 5 },
    aqi: { min: 150, max: 250, step: 12 },
    co: { min: 1.5, max: 4.0, step: 0.2 },
    no2: { min: 80, max: 200, step: 12 },
    temperature: { min: 28, max: 35, step: 0.7 },
    humidity: { min: 35, max: 70, step: 2 },
  },
};

// Per-location state for bounded random walks
const states = Object.fromEntries(
  LOCATIONS.map((l) => [
    l.id,
    {
      aqi: null,
      pm25: null,
      co: null,
      no2: null,
      temperature: null,
      humidity: null,
      aqiDir: Math.random() > 0.5 ? 1 : -1,
      pm25Dir: Math.random() > 0.5 ? 1 : -1,
    },
  ])
);

function randIn(min, max) {
  return min + Math.random() * (max - min);
}

function boundedStep(prev, dir, { min, max, step }) {
  if (prev === null || prev === undefined) {
    // seed near the middle
    const seed = randIn(min + (max - min) * 0.3, min + (max - min) * 0.7);
    return { value: seed, dir: Math.random() > 0.5 ? 1 : -1 };
  }
  const delta = (Math.random() * step);
  let next = prev + dir * delta;
  let nextDir = dir;
  if (next > max) { next = max; nextDir = -1; }
  if (next < min) { next = min; nextDir = 1; }
  // random flip sometimes
  if (Math.random() < 0.15) nextDir = -nextDir;
  return { value: next, dir: nextDir };
}

function nextMetrics(location) {
  const st = states[location.id];
  const spec = RANGES[location.quality];

  // AQI walk
  const aqiStep = boundedStep(st.aqi, st.aqiDir, spec.aqi);
  st.aqi = aqiStep.value;
  st.aqiDir = aqiStep.dir;

  // PM2.5 walk (independent but within color band)
  const pmStep = boundedStep(st.pm25, st.pm25Dir, spec.pm25);
  st.pm25 = pmStep.value;
  st.pm25Dir = pmStep.dir;

  // CO & NO2 walk
  st.co = boundedStep(st.co, 1, spec.co).value; // dir not important visually
  st.no2 = boundedStep(st.no2, 1, spec.no2).value;

  // Temperature & Humidity walk
  st.temperature = boundedStep(st.temperature, Math.random() > 0.5 ? 1 : -1, spec.temperature).value;
  st.humidity = boundedStep(st.humidity, Math.random() > 0.5 ? 1 : -1, spec.humidity).value;

  return {
    aqi: Math.round(st.aqi),
    pm25: +st.pm25.toFixed(1),
    co: +st.co.toFixed(2),
    no2: Math.round(st.no2),
    temperature: +st.temperature.toFixed(1),
    humidity: Math.round(st.humidity),
    trend: st.aqiDir, // +1 up, -1 down
  };
}

// Start the publish loop regardless of which client connects first
setInterval(() => {
  if (clients.length === 0) return;
  LOCATIONS.forEach((loc) => {
    const metrics = nextMetrics(loc);
    const payload = JSON.stringify({
      locationId: loc.id,
      name: loc.name,
      lat: loc.lat,
      lng: loc.lng,
      quality: loc.quality,
      ...metrics,
      ts: Date.now(),
    });
    clients.forEach(({ client, topic }) => {
      try { client.publish(topic, payload, { qos: 0, retain: MQTT_RETAIN }); } catch {}
    });
  });
}, 1000);
