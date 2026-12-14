/**
 * create-workout.mjs
 *
 * Create a workout from a JSON plan (the "API" path — hand Claude a plan, it creates
 * the workout without the UI). See docs/add-workouts.md.
 *
 * Plan file (JSON), either a fresh workout:
 *   {
 *     "name": "Cut 2027",
 *     "description": "optional",
 *     "days": [
 *       { "name": "Upper B", "day": "Friday", "focus": "Hypertrophy",
 *         "exercises": [ { "slotId": "ub-press", "name": "Incline DB Press",
 *                          "sets": 4, "repRange": [8,12], "rir": 2, "rest": "90 sec",
 *                          "subs": ["Machine Incline Press"] } ] }
 *     ]
 *   }
 * ...or a clone of an existing workout:
 *   { "cloneFrom": "spring2026", "name": "Spring 2026 (deload)" }
 *
 * Does NOT set the new workout active. Use the UI, or set APP_STATE/ACTIVE_WORKOUT.
 *
 * Usage:
 *   node scripts/create-workout.mjs <plan.json>
 */

import { readFileSync } from 'fs'
import { resolve, dirname, isAbsolute } from 'path'
import { fileURLToPath } from 'url'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb'
import { generateWorkoutId, cloneDays, slugify } from '../frontend/src/lib/workouts.js'
import { TAG_COLORS } from '../frontend/src/constants/tags.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')

const planArg = process.argv[2]
if (!planArg) { console.error('Usage: node scripts/create-workout.mjs <plan.json>'); process.exit(1) }
const planPath = isAbsolute(planArg) ? planArg : resolve(process.cwd(), planArg)
const plan = JSON.parse(readFileSync(planPath, 'utf8'))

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
const workoutPK = id => `PROGRAM#${id}`

async function getRegistry() {
  const res = await db.send(new GetCommand({ TableName: TABLE, Key: { PK: APP_STATE_PK, SK: 'WORKOUTS' } }))
  return res.Item?.workouts || []
}

async function getWorkoutDays(workoutId) {
  const res = await db.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
    ExpressionAttributeValues: { ':pk': workoutPK(workoutId), ':prefix': 'SESSION_TYPE#' },
  }))
  return (res.Items || []).map(({ PK, SK, ...data }) => ({ dayId: data.dayId || SK.replace('SESSION_TYPE#', ''), ...data }))
}

async function createWorkout({ name, description = '', color, days = [] }) {
  if (!name) throw new Error('plan.name is required')
  const registry = await getRegistry()
  const workoutId = generateWorkoutId(name)
  const now = Date.now()
  const dayOrder = []
  for (let i = 0; i < days.length; i++) {
    const { dayId: _omit, PK, SK, ...rest } = days[i]
    const dayId = _omit || `${slugify(days[i].name)}-${now}-${i}`
    dayOrder.push(dayId)
    await db.send(new PutCommand({ TableName: TABLE, Item: { PK: workoutPK(workoutId), SK: `SESSION_TYPE#${dayId}`, dayId, ...rest } }))
  }
  const entry = {
    workoutId, name, description,
    color: color || TAG_COLORS[registry.length % TAG_COLORS.length],
    dayOrder,
    createdAt: new Date().toISOString().split('T')[0],
  }
  registry.push(entry)
  await db.send(new PutCommand({ TableName: TABLE, Item: { PK: APP_STATE_PK, SK: 'WORKOUTS', workouts: registry } }))
  return { workoutId, dayCount: dayOrder.length }
}

async function main() {
  let days = plan.days || []
  if (plan.cloneFrom) {
    const src = await getWorkoutDays(plan.cloneFrom)
    if (src.length === 0) throw new Error(`cloneFrom "${plan.cloneFrom}" has no days (or does not exist)`)
    days = cloneDays(src)
  }
  const { workoutId, dayCount } = await createWorkout({
    name: plan.name, description: plan.description, color: plan.color, days,
  })
  console.log(`✓ Created workout "${plan.name}" → ${workoutId} (${dayCount} day(s))`)
  console.log('  Not set active. Switch to it in the UI, or set APP_STATE/ACTIVE_WORKOUT.')
}

main().catch(e => { console.error(e.message); process.exit(1) })
