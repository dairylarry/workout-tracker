/**
 * update-library-defaults.mjs
 *
 * Applies audit items A + B: corrects defaultRepRange / defaultSets on library
 * entries whose values conflicted with the plan slot they serve or drifted from
 * the slot they sub into. Keeps the seed (exerciseLibrarySeed.js) and DynamoDB
 * in sync — the seed has the matching edits.
 *
 * Only defaultRepRange and defaultSets change; nothing retroactive to history.
 *
 * Usage:
 *   node scripts/update-library-defaults.mjs
 */

import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, UpdateCommand, GetCommand } from '@aws-sdk/lib-dynamodb'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')

const env = readFileSync(resolve(ROOT, 'frontend/.env.local'), 'utf8')
  .split('\n').filter(l => l.includes('=')).reduce((a, l) => {
    const [k, ...v] = l.split('='); a[k.trim()] = v.join('=').trim(); return a
  }, {})

const client = new DynamoDBClient({
  region: env.AWS_REGION || env.VITE_AWS_REGION || 'us-east-1',
  credentials: {
    accessKeyId: env.AWS_ACCESS_KEY_ID || env.VITE_AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY || env.VITE_AWS_SECRET_ACCESS_KEY,
  },
})
const db = DynamoDBDocumentClient.from(client)
const TABLE = 'workout-tracker-db'
const exerciseSK = name => `EXERCISE#${name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`

// name -> { repRange?, sets? } (only the fields that change)
const UPDATES = {
  'Machine Chest-Supported Row': { repRange: [8, 12] },
  'Chest-Supported DB Row': { repRange: [8, 12] },
  'Single-Arm DB Row': { repRange: [8, 12] },
  'Cable Lateral Raise': { repRange: [12, 20] },
  'DB Lateral Raise': { repRange: [12, 20] },
  'Incline Dumbbell Y Raise': { repRange: [12, 20] },
  'Machine Lateral Raise': { repRange: [12, 20] },
  'Hammer Curl': { repRange: [10, 15] },
  'Cross-Body Hammer Curl': { repRange: [10, 15] },
  'Tricep Bar Pushdown': { sets: 3 },
  'Tricep Rope Pushdown': { sets: 3 },
  'Band Tricep Pushdown': { sets: 3 },
}

async function main() {
  for (const [name, change] of Object.entries(UPDATES)) {
    const sk = exerciseSK(name)
    const existing = await db.send(new GetCommand({ TableName: TABLE, Key: { PK: 'EXERCISE_LIB', SK: sk } }))
    if (!existing.Item) { console.log(`  ✗ ${name}: no record at ${sk} — skipped`); continue }

    const sets = []
    const values = {}
    if (change.repRange !== undefined) { sets.push('defaultRepRange = :rr'); values[':rr'] = change.repRange }
    if (change.sets !== undefined) { sets.push('defaultSets = :ds'); values[':ds'] = change.sets }

    await db.send(new UpdateCommand({
      TableName: TABLE,
      Key: { PK: 'EXERCISE_LIB', SK: sk },
      UpdateExpression: `SET ${sets.join(', ')}`,
      ExpressionAttributeValues: values,
    }))
    const before = `${existing.Item.defaultRepRange?.join('-')} ×${existing.Item.defaultSets}`
    const after = `${(change.repRange ?? existing.Item.defaultRepRange)?.join('-')} ×${change.sets ?? existing.Item.defaultSets}`
    console.log(`  ✓ ${name}: ${before} → ${after}`)
  }
  console.log('\nDone.')
}

main().catch(e => { console.error(e); process.exit(1) })
