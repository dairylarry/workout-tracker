/**
 * delete-workout-day.mjs
 *
 * Delete one or more day templates from a workout: removes the SESSION_TYPE# items
 * and strips the ids from the workout's dayOrder in the registry. Logged sessions are
 * NOT touched (history is preserved); the script reports any it finds.
 *
 * Usage:
 *   node scripts/delete-workout-day.mjs <workoutId> <dayId> [<dayId> ...]
 */

import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, DeleteCommand, QueryCommand } from '@aws-sdk/lib-dynamodb'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')

const [workoutId, ...dayIds] = process.argv.slice(2)
if (!workoutId || dayIds.length === 0) {
  console.error('Usage: node scripts/delete-workout-day.mjs <workoutId> <dayId> [<dayId> ...]')
  process.exit(1)
}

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

async function sessionCount(pk) {
  const res = await db.send(new QueryCommand({
    TableName: TABLE, KeyConditionExpression: 'PK = :pk',
    ExpressionAttributeValues: { ':pk': pk }, Select: 'COUNT',
  }))
  return res.Count || 0
}

async function main() {
  for (const dayId of dayIds) {
    // Report any logged sessions (old + new key scheme) — not deleted.
    const legacy = await sessionCount(`SESSION#${dayId}`)
    const scoped = await sessionCount(`SESSION#${workoutId}#${dayId}`)
    if (legacy || scoped) {
      console.log(`  · ${dayId}: ${legacy + scoped} logged session(s) preserved in history`)
    }
    await db.send(new DeleteCommand({
      TableName: TABLE, Key: { PK: `PROGRAM#${workoutId}`, SK: `SESSION_TYPE#${dayId}` },
    }))
    console.log(`  ✓ deleted day template ${dayId}`)
  }

  // Strip from dayOrder in the registry.
  const regRes = await db.send(new GetCommand({ TableName: TABLE, Key: { PK: APP_STATE_PK, SK: 'WORKOUTS' } }))
  const registry = regRes.Item?.workouts || []
  const w = registry.find(x => x.workoutId === workoutId)
  if (w?.dayOrder) {
    const before = w.dayOrder.length
    w.dayOrder = w.dayOrder.filter(id => !dayIds.includes(id))
    if (w.dayOrder.length !== before) {
      await db.send(new PutCommand({ TableName: TABLE, Item: { PK: APP_STATE_PK, SK: 'WORKOUTS', workouts: registry } }))
      console.log(`  ✓ dayOrder: ${before} → ${w.dayOrder.length} [${w.dayOrder.join(', ')}]`)
    }
  }
  console.log('\nDone.')
}

main().catch(e => { console.error(e); process.exit(1) })
