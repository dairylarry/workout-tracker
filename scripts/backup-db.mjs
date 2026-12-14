/**
 * backup-db.mjs
 *
 * Full backup of the workout-tracker DynamoDB table to a timestamped JSON file in
 * exports/ (gitignored). Because the table cannot be Scanned, this queries every
 * known partition key: APP_STATE, each workout (PROGRAM#<id>) and its sessions
 * (SESSION#<dayId> for every dayId in every workout's dayOrder), plus the exercise
 * library, 5/3/1 config, core routines, tags, and bodyweight.
 *
 * The JSON holds raw items and can be restored with a companion put-loop if needed.
 *
 * Usage:
 *   node scripts/backup-db.mjs
 */

import { readFileSync, mkdirSync, writeFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb'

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

async function main() {
  const all = []
  const add = items => { all.push(...items); return items.length }

  // Singletons / fixed partitions.
  add(await queryAll('APP_STATE'))
  add(await queryAll('EXERCISE_LIB'))
  add(await queryAll('531_CONFIG'))
  add(await queryAll('CORE_ROUTINE'))
  add(await queryAll('TAGS'))
  add(await queryAll('BODYWEIGHT'))

  // Workouts: registry gives the workout ids (incl. soft-deleted) and their day ids.
  const regRes = await db.send(new GetCommand({ TableName: TABLE, Key: { PK: 'APP_STATE', SK: 'WORKOUTS' } }))
  const registry = regRes.Item?.workouts || []
  const workoutIds = new Set(['spring2026', ...registry.map(w => w.workoutId)])
  for (const id of workoutIds) add(await queryAll(`PROGRAM#${id}`))

  // Sessions: every dayId referenced by any workout's dayOrder.
  const dayIds = new Set()
  for (const w of registry) (w.dayOrder || []).forEach(d => dayIds.add(d))
  let sessionCount = 0
  for (const dayId of dayIds) sessionCount += add(await queryAll(`SESSION#${dayId}`))

  const today = new Date().toISOString().replace(/[:.]/g, '-')
  const outDir = resolve(ROOT, 'exports')
  mkdirSync(outDir, { recursive: true })
  const outPath = resolve(outDir, `backup-${today}.json`)
  writeFileSync(outPath, JSON.stringify({ exportedAt: new Date().toISOString(), table: TABLE, itemCount: all.length, items: all }, null, 2), 'utf8')

  console.log(`✓ Backed up ${all.length} items (${sessionCount} sessions, ${workoutIds.size} workout partition(s))`)
  console.log(`  → ${outPath}`)
}

main().catch(e => { console.error(e); process.exit(1) })
