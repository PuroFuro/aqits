import { NextRequest } from 'next/server'

// Lazy import to avoid bundling driver in edge; runtime nodejs
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Query = {
  locationId?: string
  location?: string
  from?: string
  to?: string
  limit?: string
  latest?: string
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const q: Query = {
    locationId: searchParams.get('locationId') || undefined,
    location: searchParams.get('location') || undefined,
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

  const mongoMod: any = await import('mongodb')
  const client = new mongoMod.MongoClient(uri)

  try {
    await client.connect()
    const coll = client.db(dbName).collection(collName)

    const filter: any = {}
    const loc = q.location || q.locationId
    if (loc) filter.Location = loc

    // Use ObjectId time component for range filtering since docs no longer store ts
    const idRange: any = {}
    if (q.from) {
      const fromDate = parseDateParam(q.from)
      if (fromDate) idRange.$gte = mongoMod.ObjectId.createFromTime(Math.floor(fromDate.getTime() / 1000))
    }
    if (q.to) {
      const toDate = parseDateParam(q.to)
      if (toDate) idRange.$lte = mongoMod.ObjectId.createFromTime(Math.floor(toDate.getTime() / 1000))
    }
    if (Object.keys(idRange).length) filter._id = idRange

    let cursor = coll.find(filter).sort({ _id: -1 })

    // latest=true returns only the latest per location or latest overall if no locationId
    if (q.latest === 'true') {
      if (loc) {
        const doc = await coll.find({ Location: loc }).sort({ _id: -1 }).limit(1).next()
        return jsonResponse(doc ? [doc] : [])
      } else {
        const docs = await coll.aggregate([
          { $sort: { Location: 1, _id: -1 } },
          { $group: { _id: '$Location', doc: { $first: '$$ROOT' } } },
          { $replaceWith: '$doc' },
          { $sort: { Location: 1 } },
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

function parseDateParam(v: string): Date | null {
  const n = Number(v)
  const d = isNaN(n) ? new Date(v) : new Date(n)
  return isNaN(d.getTime()) ? null : d
}
