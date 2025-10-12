import { NextRequest } from 'next/server'

// Lazy import to avoid bundling driver in edge; runtime nodejs
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Query = {
  locationId?: string
  from?: string
  to?: string
  limit?: string
  latest?: string
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const q: Query = {
    locationId: searchParams.get('locationId') || undefined,
    from: searchParams.get('from') || undefined,
    to: searchParams.get('to') || undefined,
    limit: searchParams.get('limit') || undefined,
    latest: searchParams.get('latest') || undefined,
  }

  const uri = process.env.MONGODB_URI
  const dbName = process.env.MONGODB_DB || 'aqits'
  const collName = process.env.MONGODB_COLLECTION || 'measurements'

  if (!uri) {
    return new Response(JSON.stringify({ error: 'MONGODB_URI is not set' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }

  const { MongoClient } = await import('mongodb')
  const client = new MongoClient(uri)

  try {
    await client.connect()
    const coll = client.db(dbName).collection(collName)

    const filter: any = {}
    if (q.locationId) filter.locationId = q.locationId

    const timeFilter: any = {}
    if (q.from) {
      const fromDate = new Date(isNaN(+q.from!) ? q.from! : +q.from!)
      if (!isNaN(fromDate.getTime())) timeFilter.$gte = fromDate
    }
    if (q.to) {
      const toDate = new Date(isNaN(+q.to!) ? q.to! : +q.to!)
      if (!isNaN(toDate.getTime())) timeFilter.$lte = toDate
    }
    if (Object.keys(timeFilter).length) filter.ts = timeFilter

    let cursor = coll.find(filter).sort({ ts: -1 })

    // latest=true returns only the latest per location or latest overall if no locationId
    if (q.latest === 'true') {
      if (q.locationId) {
        const doc = await coll.find({ locationId: q.locationId }).sort({ ts: -1 }).limit(1).next()
        return jsonResponse(doc ? [doc] : [])
      } else {
        const docs = await coll.aggregate([
          { $sort: { locationId: 1, ts: -1 } },
          { $group: { _id: '$locationId', doc: { $first: '$$ROOT' } } },
          { $replaceWith: '$doc' },
          { $sort: { locationId: 1 } },
        ]).toArray()
        return jsonResponse(docs)
      }
    }

    const limit = clamp(parseInt(q.limit || '100', 10), 1, 1000)
    const docs = await cursor.limit(limit).toArray()
    return jsonResponse(docs)
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e?.message || String(e) }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  } finally {
    try { await client.close() } catch {}
  }
}

function clamp(n: number, min: number, max: number) { return Math.max(min, Math.min(max, n)) }

function jsonResponse(data: any) {
  return new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}
