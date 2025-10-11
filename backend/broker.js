const aedes = require('aedes')();
const net = require('net');
const http = require('http');
const WebSocket = require('ws');
const { WebSocketServer } = WebSocket;

const TCP_PORT = process.env.MQTT_TCP_PORT ? Number(process.env.MQTT_TCP_PORT) : 1883;
const WS_PORT = process.env.MQTT_WS_PORT ? Number(process.env.MQTT_WS_PORT) : 8888;

// TCP listener
const tcpServer = net.createServer(aedes.handle);
tcpServer.listen(TCP_PORT, () => {
  console.log(`MQTT broker (TCP) listening on :${TCP_PORT}`);
});

// WebSocket listener for browser or ws clients
const httpServer = http.createServer();
const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', function connection (ws) {
  const stream = WebSocket.createWebSocketStream(ws);
  aedes.handle(stream);
});

httpServer.listen(WS_PORT, () => {
  console.log(`MQTT broker (WebSocket) listening on :${WS_PORT}`);
});

process.on('SIGINT', () => {
  console.log('Shutting down broker...');
  tcpServer.close();
  httpServer.close();
  aedes.close(() => process.exit(0));
});
