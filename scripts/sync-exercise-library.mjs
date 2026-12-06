/**
 * sync-exercise-library.mjs
 *
 * Fixes two categories of issues found by cross-referencing the program config
 * against the exercise library:
 *
 * 1. Slug mismatches: program config subs stored as human-readable names but
 *    the library entry uses a slug-timestamp ID. Updates the program config to
 *    use the slug ID so exercise history lands in the right library record.
 *
 *    - upper-b ub-row: 'T-Bar Row' → 't-bar-row-1790353668642'
 *    - lower-b lb-squat: 'Belt Squat' → 'belt-squat-1790256351080'
 *
 * 2. Missing library entries: exercises used as base name or sub in the program
 *    config that have no EXERCISE_LIB record at all. Creates them so history
 *    can be tracked.
 *
 *    - EZ Bar Skullcrusher (upper-a ua-tri base)
 *    - Overhead Cable Extension (upper-a ua-tri sub)
 *
 * Usage:
 *   node scripts/sync-exercise-library.mjs
 */

import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, QueryCommand, PutCommand, GetCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb'

// Mirror of frontend/src/lib/exerciseKey.js — keep in sync.
const exerciseSK = name => `EXERCISE#${name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`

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
const PROGRAM_PK = 'PROGRAM#spring2026'

// --- 1. Fix slug mismatches in program config ---

async function fixProgramSubs(sessionType, slotId, replacements) {
  const res = await db.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
    ExpressionAttributeValues: { ':pk': PROGRAM_PK, ':prefix': `SESSION_TYPE#${sessionType}` },
  }))
  const item = res.Items?.[0]
  if (!item) { console.log(`  Skipping ${sessionType} — not found`); return }

  const updated = {
    ...item,
    exercises: item.exercises.map(ex => {
      if (ex.slotId !== slotId) return ex
      return {
        ...ex,
        subs: ex.subs.map(s => {
          const name = typeof s === 'object' ? s.name : s
          return replacements[name] ?? s
        }),
      }
    }),
  }

  const slot = updated.exercises.find(e => e.slotId === slotId)
  await db.send(new PutCommand({ TableName: TABLE, Item: updated }))
  console.log(`  ✓ ${sessionType} ${slotId} subs: ${JSON.stringify(slot.subs)}`)
}

// --- 2. Add missing library entries ---

async function ensureLibraryEntry(name, entry) {
  const sk = exerciseSK(name)

  // Clean up any orphan written under a raw (un-normalized) SK by an earlier run.
  const rawSK = `EXERCISE#${name}`
  if (rawSK !== sk) {
    const orphan = await db.send(new GetCommand({ TableName: TABLE, Key: { PK: 'EXERCISE_LIB', SK: rawSK } }))
    if (orphan.Item) {
      await db.send(new DeleteCommand({ TableName: TABLE, Key: { PK: 'EXERCISE_LIB', SK: rawSK } }))
      console.log(`  ✓ Removed orphan raw-SK entry: ${rawSK}`)
    }
  }

  const existing = await db.send(new GetCommand({ TableName: TABLE, Key: { PK: 'EXERCISE_LIB', SK: sk } }))
  if (existing.Item) {
    console.log(`  ✓ ${name} already exists at ${sk}, skipping`)
    return
  }
  await db.send(new PutCommand({
    TableName: TABLE,
    Item: { PK: 'EXERCISE_LIB', SK: sk, name, ...entry, history: [] },
  }))
  console.log(`  ✓ Created library entry: ${name} (${sk})`)
}

// --- Main ---

async function main() {
  console.log('Fixing slug mismatches in program config...')
  await fixProgramSubs('upper-b', 'ub-row', { 'T-Bar Row': 't-bar-row-1790353668642' })
  await fixProgramSubs('lower-b', 'lb-squat', { 'Belt Squat': 'belt-squat-1790256351080' })

  console.log('\nAdding missing library entries...')
  await ensureLibraryEntry('EZ Bar Skullcrusher', {
    displayName: 'EZ Bar Skullcrusher',
    family: 'extension',
    muscleGroups: ['triceps'],
    defaultRepRange: [8, 12],
    defaultSets: 4,
    createdAt: new Date().toISOString().split('T')[0],
  })
  await ensureLibraryEntry('Overhead Cable Extension', {
    displayName: 'Overhead Cable Extension',
    family: 'extension',
    muscleGroups: ['triceps'],
    defaultRepRange: [8, 12],
    defaultSets: 3,
    createdAt: new Date().toISOString().split('T')[0],
  })

  console.log('\nDone.')
}

main().catch(e => { console.error(e); process.exit(1) })
