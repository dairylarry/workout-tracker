/**
 * migrate-workouts.mjs
 *
 * Phase 2 migration for multi-workout support (see docs/add-workouts.md). Idempotent.
 *
 * Does, for the existing program only:
 *   1. Registers the current program as workout `spring2026` / "Spring 2026" in the
 *      workout registry (APP_STATE/WORKOUTS), with dayOrder from the current days.
 *   2. Sets the active-workout pointer to `spring2026` (only if unset).
 *   3. Backfills a `dayId` field onto each existing day template (SESSION_TYPE#*),
 *      matching the new model where days carry their own id.
 *
 * Does NOT rewrite session records — the session key change ships in Phase 3 together
 * with the session-function change, so data and code move at once.
 *
 * Usage:
 *   node scripts/migrate-workouts.mjs
 */

import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { TAG_COLORS } from '../frontend/src/constants/tags.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')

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
const APP_STATE_PK = 'APP_STATE'
const WORKOUT_ID = 'spring2026'
const WORKOUT_NAME = 'Spring 2026'
const PROGRAM_PK = `PROGRAM#${WORKOUT_ID}`
const SESSION_ORDER = ['lower-a', 'upper-a', 'lower-b', 'upper-b', 'upper-c']

async function main() {
  // 1. Read current day templates.
  const res = await db.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
    ExpressionAttributeValues: { ':pk': PROGRAM_PK, ':prefix': 'SESSION_TYPE#' },
  }))
  const dayItems = res.Items || []
  const dayIds = dayItems.map(i => i.SK.replace('SESSION_TYPE#', ''))
  // Order by SESSION_ORDER, then any extras.
  const dayOrder = [
    ...SESSION_ORDER.filter(id => dayIds.includes(id)),
    ...dayIds.filter(id => !SESSION_ORDER.includes(id)),
  ]
  console.log('Day templates:', dayOrder.join(', '))

  // 2. Backfill dayId on each day template (idempotent).
  for (const item of dayItems) {
    const dayId = item.SK.replace('SESSION_TYPE#', '')
    if (item.dayId === dayId) continue
    await db.send(new PutCommand({ TableName: TABLE, Item: { ...item, dayId } }))
    console.log(`  ✓ backfilled dayId on ${dayId}`)
  }

  // 3. Upsert registry entry for spring2026.
  const regRes = await db.send(new GetCommand({ TableName: TABLE, Key: { PK: APP_STATE_PK, SK: 'WORKOUTS' } }))
  const registry = regRes.Item?.workouts || []
  const i = registry.findIndex(w => w.workoutId === WORKOUT_ID)
  const entry = {
    workoutId: WORKOUT_ID,
    name: WORKOUT_NAME,
    description: '',
    color: TAG_COLORS[0],
    dayOrder,
    createdAt: new Date().toISOString().split('T')[0],
  }
  if (i === -1) registry.push(entry)
  else registry[i] = { ...entry, ...registry[i], dayOrder } // keep existing name/desc edits, refresh dayOrder
  await db.send(new PutCommand({ TableName: TABLE, Item: { PK: APP_STATE_PK, SK: 'WORKOUTS', workouts: registry } }))
  console.log(`  ✓ registry: ${WORKOUT_ID} (${registry.length} workout(s) total)`)

  // 4. Set active pointer only if unset.
  const activeRes = await db.send(new GetCommand({ TableName: TABLE, Key: { PK: APP_STATE_PK, SK: 'ACTIVE_WORKOUT' } }))
  if (!activeRes.Item?.workoutId) {
    await db.send(new PutCommand({ TableName: TABLE, Item: { PK: APP_STATE_PK, SK: 'ACTIVE_WORKOUT', workoutId: WORKOUT_ID } }))
    console.log(`  ✓ active workout set → ${WORKOUT_ID}`)
  } else {
    console.log(`  · active workout already set → ${activeRes.Item.workoutId}`)
  }

  // 5. Backfill workoutId/workoutName onto existing sessions (idempotent).
  //    Sessions keep their SESSION#<dayId> key; we only add the fields.
  let stamped = 0
  for (const dayId of dayOrder) {
    const sres = await db.send(new QueryCommand({
      TableName: TABLE, KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': `SESSION#${dayId}` },
    }))
    for (const s of sres.Items || []) {
      if (s.workoutId) continue
      await db.send(new UpdateCommand({
        TableName: TABLE,
        Key: { PK: s.PK, SK: s.SK },
        UpdateExpression: 'SET workoutId = :wid, workoutName = :wn',
        ExpressionAttributeValues: { ':wid': WORKOUT_ID, ':wn': WORKOUT_NAME },
      }))
      stamped++
    }
  }
  console.log(`  ✓ stamped workoutId/workoutName on ${stamped} session(s)`)

  console.log('\nDone.')
}

main().catch(e => { console.error(e); process.exit(1) })
