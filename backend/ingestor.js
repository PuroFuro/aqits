// MQTT -> MongoDB Atlas ingestor
// Subscribes to MQTT topic and stores messages into MongoDB

// Load environment from .env.local for standalone script
try {
  const path = require('path');
  const fs = require('fs');
  const dotenv = require('dotenv');
  const envPathLocal = path.join(__dirname, '..', '.env.local');
  const envPath = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envPathLocal)) dotenv.config({ path: envPathLocal });
  else if (fs.existsSync(envPath)) dotenv.config({ path: envPath });
} catch {}

const mqtt = require('mqtt');
const { MongoClient } = require('mongodb');

// MQTT configuration (reuse same env keys as the app/publisher)
const MQTT_URL = process.env.MQTT_URL || process.env.MQTT_TCP_URL || 'mqtt://localhost:1883';
const MQTT_USERNAME = process.env.MQTT_USERNAME;
const MQTT_PASSWORD = process.env.MQTT_PASSWORD;
const MQTT_TOPIC = process.env.MQTT_TOPIC || 'aqits/measurements';

// MongoDB configuration
const MONGODB_URI = process.env.MONGODB_URI || '';
const MONGODB_DB = process.env.MONGODB_DB || 'aqits';
const MONGODB_COLLECTION = process.env.MONGODB_COLLECTION || 'measurements';

if (!MONGODB_URI) {
  console.warn('[ingestor] MONGODB_URI is not set. Please add it to .env.local');
}

let mqttClient = null;
let mongoClient = null;
let collection = null;

async function connectMongo() {
  mongoClient = new MongoClient(MONGODB_URI, {
    // reasonable defaults
    serverSelectionTimeoutMS: 10000,
  });
  await mongoClient.connect();
  const db = mongoClient.db(MONGODB_DB);
  collection = db.collection(MONGODB_COLLECTION);
  // Indexes for new schema (Location + recency)
  try {
    await collection.createIndex({ Location: 1, _id: -1 });
  } catch (e) {
    console.warn('[ingestor] index creation warning:', e?.message || String(e));
  }
  console.log('[ingestor] connected to MongoDB, db:', MONGODB_DB, 'collection:', MONGODB_COLLECTION);
}

function connectMqtt() {
  const opts = {
    clientId: 'aqits-ingestor-' + Math.random().toString(16).slice(2),
    username: MQTT_USERNAME,
    password: MQTT_PASSWORD,
    reconnectPeriod: 2000,
  };
  if (MQTT_URL.startsWith('wss')) opts.protocol = 'wss';
  else if (MQTT_URL.startsWith('ws')) opts.protocol = 'ws';
  console.log('[ingestor] connecting to MQTT:', MQTT_URL);
  mqttClient = mqtt.connect(MQTT_URL, opts);
  mqttClient.on('connect', () => {
    console.log('[ingestor] MQTT connected to', MQTT_URL);
    mqttClient.subscribe(MQTT_TOPIC, (err) => {
      if (err) console.error('[ingestor] subscribe error:', err?.message || err);
      else console.log('[ingestor] subscribed to topic:', MQTT_TOPIC);
    });
  });
  mqttClient.on('error', (err) => {
    console.error('[ingestor] MQTT error:', err?.message || err);
  });
  mqttClient.on('message', async (_topic, payload) => {
    if (!collection) return;
    let msg = null;
    try { msg = JSON.parse(payload.toString()); } catch {
      return; // ignore non-JSON
    }
    try {
      // Store only requested fields
      const doc = {
        Location: msg.name || msg.locationId || 'Unknown',
        Quality: msg.quality,
        AQI: typeof msg.aqi === 'number' ? msg.aqi : undefined,
        PM25: typeof msg.pm25 === 'number' ? msg.pm25 : undefined,
        CO: typeof msg.co === 'number' ? msg.co : undefined,
        NO2: typeof msg.no2 === 'number' ? msg.no2 : undefined,
        Temp: typeof msg.temperature === 'number' ? msg.temperature : undefined,
        Humidity: typeof msg.humidity === 'number' ? msg.humidity : undefined,
      };
      await collection.insertOne(doc);
    } catch (e) {
      console.error('[ingestor] insert error:', e?.message || e);
    }
  });
}

async function main() {
  try {
    await connectMongo();
    connectMqtt();
  } catch (e) {
    console.error('[ingestor] failed to start:', e?.message || e);
    process.exit(1);
  }
}

function shutdown() {
  console.log('\n[ingestor] shutting down...');
  try { mqttClient?.end(true); } catch {}
  try { mongoClient?.close(true); } catch {}
  setTimeout(() => process.exit(0), 300);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main();
