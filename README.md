# AQITS – ITS Air Quality Demo

Real-time air-quality map using MQTT. A small backend publisher simulates three locations, and the Next.js app consumes measurements over Server-Sent Events (SSE). You can run everything against HiveMQ Cloud (recommended) or use the included local broker for offline dev.

## Locations and colors
1. Main ITS – green
2. Gerbang Elektro – yellow
3. Bundaran ITS – red

## Quick start with HiveMQ Cloud
1) Copy env example and fill in your Cloud credentials

   Copy `aqits/.env.local.example` to `aqits/.env.local` and set:

   - `MQTT_URL=mqtts://<your-host>.s1.eu.hivemq.cloud:8883`
     - Used by the SSE API to SUBSCRIBE securely over TLS (TCP)
   - `MQTT_USERNAME`, `MQTT_PASSWORD`
   - `MQTT_TOPIC=aqits/measurements` (or your topic)
   - Optional: set secondary publisher target for WebSocket TLS
     - `MQTT_URL_2=wss://<your-host>.s1.eu.hivemq.cloud:8884/mqtt`
     - `MQTT_USERNAME_2`, `MQTT_PASSWORD_2`
     - `MQTT_TOPIC_2=aqits/measurements`
     - `MQTT_RETAIN=true` if you want the last message retained

2) Start the simulator and the app (from the `aqits/` folder)

   - Publisher (sends random data every second to your HiveMQ topic):
     - `npm run backend:publisher`
   - App (Next.js dev server):
     - `npm run dev`

   Open http://localhost:3000 and you should see live updates on the three markers.

3) Verify via the built-in MQTT WebSocket viewer (optional)

   Navigate to `/mqtt-test` in the app. Enter your `wss://...:8884/mqtt` URL and credentials, set the topic, and press Connect to view live messages.

Notes:
- The browser does not connect to MQTT directly for the map; it consumes `/api/stream` which bridges MQTT to SSE on the server. This keeps credentials and TLS on the server side.
- The publisher can push to two brokers at once (e.g., local and HiveMQ) using `MQTT_URL` and `MQTT_URL_2`.

## Store data in MongoDB Atlas (optional)
You can persist all incoming measurements to MongoDB Atlas using the ingestor script:

1) Configure MongoDB in `.env.local`:
  - `MONGODB_URI=mongodb+srv://<user>:<pass>@<cluster>/?retryWrites=true&w=majority&appName=<app>`
  - `MONGODB_DB=aqits` (default)
  - `MONGODB_COLLECTION=measurements` (default)
2) Run the ingestor (from `aqits/`):
  - `npm run backend:ingestor`

The ingestor subscribes to `MQTT_TOPIC` and inserts each JSON message. It creates helpful indexes on `ts` and `(locationId, ts)` and stores timestamps as both Date (`ts`) and epoch milliseconds (`tsMs`).

## Query stored measurements via API
Once the ingestor is running and your MongoDB env is set, you can retrieve data from the app’s API.

Endpoint:
- `GET /api/measurements`

Query parameters:
- `locationId` (optional): filter by location id (e.g., `main-its`)
- `from` (optional): ISO datetime or epoch ms (inclusive)
- `to` (optional): ISO datetime or epoch ms (inclusive)
- `limit` (optional): max docs to return (1–1000, default 100)
- `latest` (optional): `true` to get only the latest document(s)
  - If `locationId` provided → latest for that location
  - If not provided → latest per each location

Examples:
- Latest per location: `/api/measurements?latest=true`
- Latest for Main ITS only: `/api/measurements?latest=true&locationId=main-its`
- Last 200 docs for Bundaran ITS in a time range:
  `/api/measurements?locationId=bundaran-its&from=2025-10-10T00:00:00Z&to=2025-10-12T23:59:59Z&limit=200`

## Offline/local development (optional)
If you prefer to run locally without HiveMQ:

1) Start the local broker:
   - `npm run backend:broker`
   - Broker runs on TCP :1883 and WebSocket :8888
2) Set env for local targets (in `.env.local`):
   - `MQTT_URL=ws://localhost:8888` (publisher primary)
   - `MQTT_URL_2=` (leave empty or point to cloud)
   - For the SSE API, omit `MQTT_URL` to default to `mqtt://localhost:1883` or set `MQTT_URL=mqtt://localhost:1883`
3) Start the publisher and app as usual:
   - `npm run backend:publisher`
   - `npm run dev`

## Troubleshooting
- If you see no data on the map:
  - Ensure the publisher is connected (check its console logs).
  - Confirm `MQTT_URL`/`MQTT_URL_2` and credentials are correct.
  - Verify the topic names match between publisher and subscriber (`MQTT_TOPIC` and `MQTT_TOPIC_2`).
- HiveMQ Cloud specifics:
  - Subscriber (SSE API) typically uses `mqtts://<host>:8883`.
  - Browser viewer and some clients use `wss://<host>:8884/mqtt`.
- Ports in use: you can customize local broker ports with `MQTT_TCP_PORT` and `MQTT_WS_PORT`.
