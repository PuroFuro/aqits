import { NextRequest } from 'next/server'
import type { NextResponse } from 'next/server'
// Use require to avoid type issues in Next.js edge/runtime
// eslint-disable-next-line @typescript-eslint/no-var-requires
const mqtt = require('mqtt') as typeof import('mqtt')

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  let alive = true
  let client: any = null
  let interval: NodeJS.Timeout | null = null
  let cleanupRef: (() => void) | null = null

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder()

      const send = (evt: string, data: any) => {
        if (!alive) return
        try {
          controller.enqueue(encoder.encode(`event: ${evt}\n`))
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
        } catch {
          alive = false
        }
      }

      // Connect to broker (supports mqtt://, mqtts://, ws://, wss://)
      const brokerUrl = process.env.MQTT_URL || process.env.MQTT_TCP_URL || 'mqtt://localhost:1883'
      const username = process.env.MQTT_USERNAME
      const password = process.env.MQTT_PASSWORD
      const options: any = {
        reconnectPeriod: 2000,
      }
      if (username) options.username = username
      if (password) options.password = password
      client = mqtt.connect(brokerUrl, options)

      const onConnect = () => {
        send('status', { connected: true })
  const topic = process.env.MQTT_TOPIC || 'aqits/measurements'
  client.subscribe(topic)
      }
      const onMessage = (_topic: any, payload: any) => {
        if (!alive) return
        try {
          const msg = JSON.parse(payload.toString())
          send('measurement', msg)
        } catch {}
      }
      const onError = (err: any) => {
        send('status', { error: err?.message || String(err) })
      }

      client.on('connect', onConnect)
      client.on('message', onMessage)
      client.on('error', onError)

      interval = setInterval(() => {
        if (!alive) return
        send('ping', Date.now())
      }, 15000)

      const cleanup = () => {
        if (!alive) return
        alive = false
        if (interval) { clearInterval(interval); interval = null }
        try {
          client?.off('connect', onConnect)
          client?.off('message', onMessage)
          client?.off('error', onError)
        } catch {}
        try { client?.end(true) } catch {}
        try { controller.close() } catch {}
      }
      cleanupRef = cleanup

      // Abort when the request is closed by the client
      try {
        (req as any)?.signal?.addEventListener?.('abort', cleanup)
      } catch {}
    },
    cancel() {
      // stream closed by client
      try { cleanupRef?.() } catch {}
    }
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    }
  })
}
