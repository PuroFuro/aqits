"use client";

import { useEffect, useMemo, useRef, useState } from "react";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const mqtt = require("mqtt") as typeof import("mqtt");

export default function MqttTestPage() {
  const [url, setUrl] = useState<string>("wss://5505b4c10bd84f149fa523af0a274d2a.s1.eu.hivemq.cloud:8884/mqtt");
  const [topic, setTopic] = useState<string>("aqits/measurements");
  const [username, setUsername] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [status, setStatus] = useState<string>("disconnected");
  const [messages, setMessages] = useState<string[]>([]);
  const clientRef = useRef<any>(null);

  const canConnect = useMemo(() => !!url && !!topic, [url, topic]);

  const connect = () => {
    try {
      if (clientRef.current) {
        clientRef.current.end(true);
        clientRef.current = null;
      }
      setStatus("connecting...");
      const client = mqtt.connect(url, {
        clientId: "aqits-viewer-" + Math.random().toString(16).slice(2),
        protocol: url.startsWith('wss') ? 'wss' : 'ws',
        username: username || undefined,
        password: password || undefined,
      });
      clientRef.current = client;
      client.on("connect", () => {
        setStatus("connected");
        client.subscribe(topic);
      });
      client.on("message", (_t: string, payload: Buffer) => {
        const text = payload.toString();
        setMessages((prev) => {
          const arr = [text, ...prev];
          return arr.slice(0, 50);
        });
      });
      client.on("error", (err: any) => {
        setStatus("error: " + (err?.message || String(err)));
      });
      client.on("close", () => setStatus("disconnected"));
    } catch (e: any) {
      setStatus("error: " + e?.message || String(e));
    }
  };

  const disconnect = () => {
    try {
      clientRef.current?.end(true);
    } finally {
      clientRef.current = null;
      setStatus("disconnected");
    }
  };

  useEffect(() => {
    return () => {
      try { clientRef.current?.end(true); } catch {}
      clientRef.current = null;
    };
  }, []);

  return (
    <div className="p-4 max-w-3xl mx-auto">
      <h1 className="text-xl font-semibold mb-3">MQTT WebSocket Viewer</h1>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 items-end mb-3">
        <div className="md:col-span-2">
          <label className="block text-sm mb-1">WebSocket URL</label>
          <input
            className="w-full border rounded px-2 py-1"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="wss://<host>:8884/mqtt"
          />
        </div>
        <div>
          <label className="block text-sm mb-1">Topic</label>
          <input
            className="w-full border rounded px-2 py-1"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="aqits/measurements"
          />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 items-end mb-3">
        <div>
          <label className="block text-sm mb-1">Username</label>
          <input className="w-full border rounded px-2 py-1" value={username} onChange={(e)=>setUsername(e.target.value)} />
        </div>
        <div>
          <label className="block text-sm mb-1">Password</label>
          <input type="password" className="w-full border rounded px-2 py-1" value={password} onChange={(e)=>setPassword(e.target.value)} />
        </div>
      </div>
      <div className="flex items-center gap-2 mb-3">
        <button
          className="px-3 py-1.5 rounded bg-green-600 text-white disabled:opacity-50"
          onClick={connect}
          disabled={!canConnect}
        >
          Connect
        </button>
        <button
          className="px-3 py-1.5 rounded bg-gray-200"
          onClick={disconnect}
        >
          Disconnect
        </button>
        <span className="text-sm text-black/70">Status: {status}</span>
      </div>

      <div className="border rounded p-2 h-[60vh] overflow-auto bg-white">
        {messages.length === 0 ? (
          <div className="text-black/60 text-sm">No messages yet. Publish to {topic} to see data.</div>
        ) : (
          <ul className="space-y-1 text-sm font-mono whitespace-pre-wrap break-words">
            {messages.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
