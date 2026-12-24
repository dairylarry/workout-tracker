/**
 * backfill-history-tags.mjs
 *
 * Re-stamps session-level tags onto exercise-history entries. A prior bug
 * (ActiveSession writing history with a stale, empty sessionTags) left most
 * history entries tagless even though the matching session carries the tags.
 *
 * For every EXERCISE_LIB record's history[], this looks up the session by
 * (sessionType, date) and sets the entry's tags/deload to match the session's
 * resolved tags. Entries whose session is missing are left untouched.
 *
 * Dry-run by default (prints every change). Pass --apply to write.
 *   node scripts/backfill-history-tags.mjs           # dry run
 *   node scripts/backfill-history-tags.mjs --apply    # write
 *
 * Back up first: node scripts/backup-db.mjs
 */
import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { resolveSessionTags } from '../frontend/src/constants/tags.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const APPLY = process.argv.includes('--apply')

const env = readFileSync(resolve(ROOT, 'frontend/.env.local'), 'utf8')
  .split('\n').filter(l => l.includes('=')).reduce((a, l) => {
    const [k, ...v] = l.split('='); a[k.trim()] = v.join('=').trim(); return a
  }, {})
const db = DynamoDBDocumentClient.from(new DynamoDBClient({
  region: env.AWS_REGION || env.VITE_AWS_REGION || 'us-east-1',
  credentials: {
    accessKeyId: env.AWS_ACCESS_KEY_ID || env.VITE_AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY || env.VITE_AWS_SECRET_ACCESS_KEY,
  },
}))
const TABLE = 'workout-tracker-db'

async function queryAll(pk) {
  const items = []
  let ExclusiveStartKey
  do {
    const res = await db.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': pk },
      ExclusiveStartKey,
    }))
    items.push(...(res.Items || []))
    ExclusiveStartKey = res.LastEvaluatedKey
  } while (ExclusiveStartKey)
  return items
}

const tagsLabel = t => (t && t.length ? t.join(',') : '—')

// Apply the session's resolved tags to a history entry; returns a new entry
// (or the same reference if nothing changed).
function withSessionTags(entry, session) {
  const resolved = resolveSessionTags(session) // tags[] incl. legacy deload bool
  const next = { ...entry }
  const before = { tags: entry.tags, deload: entry.deload }

  if (resolved.length) {
    next.tags = resolved
    if (resolved.includes('deload')) next.deload = true
    else delete next.deload
  } else {
    delete next.tags
    delete next.deload
  }

  const changed =
    tagsLabel(before.tags) !== tagsLabel(next.tags) || !!before.deload !== !!next.deload
  return { entry: next, changed, before: before.tags, after: next.tags }
}

// 1) Load all exercise-library records.
const lib = await queryAll('EXERCISE_LIB')

// 2) Load sessions for every sessionType referenced by any history entry.
const sessionTypes = new Set()
for (const ex of lib) for (const h of ex.history || []) if (h.sessionType) sessionTypes.add(h.sessionType)

const sessionsByType = {}
for (const st of sessionTypes) {
  const sessions = await queryAll(`SESSION#${st}`)
  sessionsByType[st] = {}
  for (const s of sessions) sessionsByType[st][(s.SK || '').replace('DATE#', '')] = s
}

// 3) Walk history, compute changes.
let totalChanged = 0
let totalNoSession = 0
const updates = [] // { name, sk, history }

for (const ex of lib) {
  const history = ex.history || []
  if (!history.length) continue
  let exChanged = 0
  const newHistory = history.map(h => {
    const session = sessionsByType[h.sessionType]?.[h.date]
    if (!session) { totalNoSession++; return h }
    const { entry, changed, before, after } = withSessionTags(h, session)
    if (changed) {
      exChanged++
      totalChanged++
      console.log(`  ${ex.name.padEnd(28)} ${h.date} ${h.sessionType.padEnd(10)} ${tagsLabel(before)}  ->  ${tagsLabel(after)}`)
    }
    return entry
  })
  if (exChanged) updates.push({ name: ex.name, sk: ex.SK, history: newHistory })
}

console.log(`\n${APPLY ? 'APPLYING' : 'DRY RUN'} — ${totalChanged} history entries change across ${updates.length} exercises`)
console.log(`(${totalNoSession} entries had no matching session; left untouched)`)

if (!APPLY) {
  console.log('\nNo writes performed. Re-run with --apply to write.')
  process.exit(0)
}

for (const u of updates) {
  await db.send(new UpdateCommand({
    TableName: TABLE,
    Key: { PK: 'EXERCISE_LIB', SK: u.sk },
    UpdateExpression: 'SET history = :h',
    ExpressionAttributeValues: { ':h': u.history },
  }))
  console.log(`  wrote ${u.name} (${u.history.length} entries)`)
}
console.log(`\nDone. Updated ${updates.length} exercise records.`)
