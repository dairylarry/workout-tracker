import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand, QueryCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb'
import { cacheSession, getCachedSession, cacheSessions, getCachedSessions, queueWrite } from './offlineCache'
import { exerciseSK } from './exerciseKey'
import { DEFAULT_WORKOUT_ID, generateWorkoutId, cloneDays, slugify } from './workouts'
import { TAG_COLORS } from '../constants/tags'

const client = new DynamoDBClient({
  region: import.meta.env.VITE_AWS_REGION,
  credentials: {
    accessKeyId: import.meta.env.VITE_AWS_ACCESS_KEY_ID,
    secretAccessKey: import.meta.env.VITE_AWS_SECRET_ACCESS_KEY,
  },
})

const docClient = DynamoDBDocumentClient.from(client)

const TABLE = 'workout-tracker-db'

export async function getSession(sessionType, date) {
  try {
    const response = await docClient.send(new GetCommand({
      TableName: TABLE,
      Key: { PK: `SESSION#${sessionType}`, SK: `DATE#${date}` },
    }))
    const item = response.Item || null
    if (item) cacheSession(sessionType, date, item)
    return item
  } catch (e) {
    console.warn('Offline — loading from cache:', e.message)
    return getCachedSession(sessionType, date)
  }
}

export async function putSession(session) {
  cacheSession(session.sessionType, session.date, session)
  try {
    await docClient.send(new PutCommand({ TableName: TABLE, Item: session }))
  } catch (e) {
    console.warn('Offline — queued putSession:', e.message)
    queueWrite('putSession', [session])
  }
}

export async function updateSessionField(sessionType, date, field, value) {
  // Update local cache
  const cached = getCachedSession(sessionType, date)
  if (cached) {
    cached[field] = value
    cacheSession(sessionType, date, cached)
  }
  try {
    await docClient.send(new UpdateCommand({
      TableName: TABLE,
      Key: { PK: `SESSION#${sessionType}`, SK: `DATE#${date}` },
      UpdateExpression: `SET #field = :value`,
      ExpressionAttributeNames: { '#field': field },
      ExpressionAttributeValues: { ':value': value },
    }))
  } catch (e) {
    console.warn('Offline — queued updateSessionField:', e.message)
    queueWrite('updateSessionField', [sessionType, date, field, value])
  }
}

export async function updateSessionExercises(sessionType, date, exercises) {
  // Update local cache
  const cached = getCachedSession(sessionType, date)
  if (cached) {
    cached.exercises = exercises
    cacheSession(sessionType, date, cached)
  }
  try {
    await docClient.send(new UpdateCommand({
      TableName: TABLE,
      Key: { PK: `SESSION#${sessionType}`, SK: `DATE#${date}` },
      UpdateExpression: 'SET exercises = :exercises',
      ExpressionAttributeValues: { ':exercises': exercises },
    }))
  } catch (e) {
    console.warn('Offline — queued updateSessionExercises:', e.message)
    queueWrite('updateSessionExercises', [sessionType, date, exercises])
  }
}

export async function deleteSession(sessionType, date) {
  try {
    await docClient.send(new DeleteCommand({
      TableName: TABLE,
      Key: { PK: `SESSION#${sessionType}`, SK: `DATE#${date}` },
    }))
  } catch (e) {
    console.warn('Offline — queued deleteSession:', e.message)
    queueWrite('deleteSession', [sessionType, date])
  }
}

export async function getAllSessionsForType(sessionType) {
  try {
    const response = await docClient.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': `SESSION#${sessionType}` },
      ScanIndexForward: false,
    }))
    const items = response.Items || []
    cacheSessions(sessionType, items)
    return items
  } catch (e) {
    console.warn('Offline — loading sessions from cache:', e.message)
    return getCachedSessions(sessionType) || []
  }
}

export async function getRecentSessions(sessionType, limit = 3) {
  try {
    const response = await docClient.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': `SESSION#${sessionType}` },
      ScanIndexForward: false,
      Limit: limit,
    }))
    return response.Items || []
  } catch (e) {
    console.warn('Offline — loading recent sessions from cache:', e.message)
    const cached = getCachedSessions(sessionType)
    return cached?.slice(0, limit) || []
  }
}

export async function getLastSession(sessionType) {
  try {
    const response = await docClient.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': `SESSION#${sessionType}` },
      ScanIndexForward: false,
      Limit: 1,
    }))
    const item = response.Items?.[0] || null
    return item
  } catch (e) {
    console.warn('Offline — loading last session from cache:', e.message)
    const cached = getCachedSessions(sessionType)
    return cached?.[0] || null
  }
}

// --- Bodyweight ---

export async function putBodyweight(date, weight, weightUnit, timeOfDay) {
  const item = { PK: 'BODYWEIGHT', SK: `DATE#${date}`, date, weight, weightUnit, timeOfDay }
  try {
    await docClient.send(new PutCommand({ TableName: TABLE, Item: item }))
  } catch (e) {
    console.warn('Offline — queued putBodyweight:', e.message)
    queueWrite('putBodyweight', [date, weight, weightUnit])
  }
}

export async function deleteBodyweight(date) {
  try {
    await docClient.send(new DeleteCommand({
      TableName: TABLE,
      Key: { PK: 'BODYWEIGHT', SK: `DATE#${date}` },
    }))
  } catch (e) {
    console.warn('Offline — queued deleteBodyweight:', e.message)
    queueWrite('deleteBodyweight', [date])
  }
}

export async function getAllBodyweights() {
  try {
    const response = await docClient.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': 'BODYWEIGHT' },
      ScanIndexForward: false,
    }))
    return response.Items || []
  } catch (e) {
    console.warn('Offline — failed to load bodyweights:', e.message)
    return []
  }
}

// --- Tags ---

export async function getTags() {
  try {
    const response = await docClient.send(new GetCommand({
      TableName: TABLE,
      Key: { PK: 'TAGS', SK: 'ALL' },
    }))
    return response.Item?.tags ?? null
  } catch (e) {
    console.warn('Failed to load tags:', e.message)
    return null
  }
}

export async function putTags(tags) {
  try {
    await docClient.send(new PutCommand({
      TableName: TABLE,
      Item: { PK: 'TAGS', SK: 'ALL', tags },
    }))
  } catch (e) {
    console.warn('Failed to save tags:', e.message)
  }
}

// --- 5/3/1 Config ---

export async function get531Config(exercise) {
  try {
    const response = await docClient.send(new GetCommand({
      TableName: TABLE,
      Key: { PK: '531_CONFIG', SK: `EXERCISE#${exercise}` },
    }))
    return response.Item || null
  } catch (e) {
    console.warn('Offline — failed to load 531 config:', e.message)
    return null
  }
}

export async function put531Config(exercise, trainingMax, history) {
  const item = {
    PK: '531_CONFIG',
    SK: `EXERCISE#${exercise}`,
    type: '531_CONFIG',
    exercise,
    trainingMax,
    history,
  }
  try {
    await docClient.send(new PutCommand({ TableName: TABLE, Item: item }))
  } catch (e) {
    console.warn('Offline — queued put531Config:', e.message)
    queueWrite('put531Config', [exercise, trainingMax, history])
  }
}

// --- Program Config ---

const PROGRAM_PK = 'PROGRAM#spring2026'

export async function getSessionType(sessionTypeId) {
  try {
    const response = await docClient.send(new GetCommand({
      TableName: TABLE,
      Key: { PK: PROGRAM_PK, SK: `SESSION_TYPE#${sessionTypeId}` },
    }))
    return response.Item || null
  } catch (e) {
    console.warn('Failed to load session type:', e.message)
    return null
  }
}

export async function getAllSessionTypes() {
  try {
    const response = await docClient.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
      ExpressionAttributeValues: { ':pk': PROGRAM_PK, ':prefix': 'SESSION_TYPE#' },
    }))
    return response.Items || []
  } catch (e) {
    console.warn('Failed to load session types:', e.message)
    return []
  }
}

export async function putSessionType(sessionTypeId, data) {
  const item = {
    PK: PROGRAM_PK,
    SK: `SESSION_TYPE#${sessionTypeId}`,
    ...data,
  }
  try {
    await docClient.send(new PutCommand({ TableName: TABLE, Item: item }))
  } catch (e) {
    console.warn('Failed to save session type:', e.message)
  }
}

export async function updateSessionTypeSubs(sessionTypeId, exerciseName, subs) {
  // Load current session type, update the subs for one exercise, save back
  const current = await getSessionType(sessionTypeId)
  if (!current) return
  const exercises = current.exercises.map(ex => {
    if (ex.name !== exerciseName) return ex
    return { ...ex, subs }
  })
  await putSessionType(sessionTypeId, { ...current, exercises, PK: undefined, SK: undefined })
}

// --- Workouts ---
//
// A "workout" is a named collection of day templates. Days live under
// PK=PROGRAM#<workoutId> (same scheme the original program uses). Because we cannot
// Scan, a single registry record (APP_STATE/WORKOUTS) holds the list of workout
// metadata so the UI can list workouts and resolve chips in one read. The active
// workout is a pointer record. See docs/add-workouts.md.

const APP_STATE_PK = 'APP_STATE'

function workoutPK(workoutId) {
  return `PROGRAM#${workoutId}`
}

export async function getActiveWorkoutId() {
  try {
    const res = await docClient.send(new GetCommand({
      TableName: TABLE,
      Key: { PK: APP_STATE_PK, SK: 'ACTIVE_WORKOUT' },
    }))
    return res.Item?.workoutId || DEFAULT_WORKOUT_ID
  } catch (e) {
    console.warn('Failed to load active workout:', e.message)
    return DEFAULT_WORKOUT_ID
  }
}

export async function setActiveWorkout(workoutId) {
  try {
    await docClient.send(new PutCommand({
      TableName: TABLE,
      Item: { PK: APP_STATE_PK, SK: 'ACTIVE_WORKOUT', workoutId },
    }))
  } catch (e) {
    console.warn('Failed to set active workout:', e.message)
  }
}

// The workout registry: one record listing every workout's metadata.
export async function getWorkoutRegistry() {
  try {
    const res = await docClient.send(new GetCommand({
      TableName: TABLE,
      Key: { PK: APP_STATE_PK, SK: 'WORKOUTS' },
    }))
    return res.Item?.workouts || []
  } catch (e) {
    console.warn('Failed to load workout registry:', e.message)
    return []
  }
}

async function putWorkoutRegistry(workouts) {
  await docClient.send(new PutCommand({
    TableName: TABLE,
    Item: { PK: APP_STATE_PK, SK: 'WORKOUTS', workouts },
  }))
}

// Merge a workout's metadata into the registry (create or update in place).
export async function upsertWorkoutMeta(meta) {
  const registry = await getWorkoutRegistry()
  const i = registry.findIndex(w => w.workoutId === meta.workoutId)
  if (i === -1) registry.push(meta)
  else registry[i] = { ...registry[i], ...meta }
  await putWorkoutRegistry(registry)
}

// List workouts (excludes soft-deleted unless asked).
export async function getWorkouts({ includeDeleted = false } = {}) {
  const registry = await getWorkoutRegistry()
  return includeDeleted ? registry : registry.filter(w => !w.deleted)
}

// A workout's day templates, in dayOrder (falls back to query order).
export async function getWorkoutDays(workoutId) {
  const res = await docClient.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
    ExpressionAttributeValues: { ':pk': workoutPK(workoutId), ':prefix': 'SESSION_TYPE#' },
  }))
  const days = (res.Items || []).map(({ PK, SK, ...data }) => ({
    dayId: data.dayId || SK.replace('SESSION_TYPE#', ''),
    ...data,
  }))
  const meta = (await getWorkoutRegistry()).find(w => w.workoutId === workoutId)
  const order = meta?.dayOrder
  if (!order) return days
  const byId = new Map(days.map(d => [d.dayId, d]))
  const ordered = order.map(id => byId.get(id)).filter(Boolean)
  // Append any day not listed in dayOrder (robustness against drift).
  for (const d of days) if (!order.includes(d.dayId)) ordered.push(d)
  return ordered
}

export async function putWorkoutDay(workoutId, dayId, data) {
  const { PK, SK, ...clean } = data
  await docClient.send(new PutCommand({
    TableName: TABLE,
    Item: { PK: workoutPK(workoutId), SK: `SESSION_TYPE#${dayId}`, dayId, ...clean },
  }))
}

export async function deleteWorkoutDay(workoutId, dayId) {
  await docClient.send(new DeleteCommand({
    TableName: TABLE,
    Key: { PK: workoutPK(workoutId), SK: `SESSION_TYPE#${dayId}` },
  }))
}

export async function setDayOrder(workoutId, dayOrder) {
  await upsertWorkoutMeta({ workoutId, dayOrder })
}

// Create a workout from day templates. Days without a dayId get a fresh unique one.
export async function createWorkout({ name, description = '', color, days = [] }) {
  const workoutId = generateWorkoutId(name)
  const now = Date.now()
  const existingCount = (await getWorkoutRegistry()).length
  const dayOrder = []
  for (let i = 0; i < days.length; i++) {
    const d = days[i]
    const dayId = d.dayId || `${slugify(d.name)}-${now}-${i}`
    dayOrder.push(dayId)
    await putWorkoutDay(workoutId, dayId, { ...d, dayId: undefined })
  }
  await upsertWorkoutMeta({
    workoutId,
    name,
    description,
    color: color || TAG_COLORS[existingCount % TAG_COLORS.length],
    dayOrder,
    createdAt: new Date().toISOString().split('T')[0],
  })
  return workoutId
}

// Clone an existing workout's days into a brand-new workout (fresh day ids).
export async function cloneWorkout(sourceWorkoutId, { name, description = '', color } = {}) {
  const srcDays = await getWorkoutDays(sourceWorkoutId)
  return createWorkout({ name, description, color, days: cloneDays(srcDays) })
}

// Soft-delete: hide from lists but keep meta + days + sessions so history/chips survive.
export async function softDeleteWorkout(workoutId) {
  await upsertWorkoutMeta({ workoutId, deleted: true })
}

// --- Exercise Library ---

export async function getExerciseLibrary() {
  try {
    const response = await docClient.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': 'EXERCISE_LIB' },
    }))
    return response.Items || []
  } catch (e) {
    console.warn('Failed to load exercise library:', e.message)
    return []
  }
}

export async function putExercise(exercise) {
  const item = {
    PK: 'EXERCISE_LIB',
    SK: exerciseSK(exercise.name),
    ...exercise,
  }
  try {
    await docClient.send(new PutCommand({ TableName: TABLE, Item: item }))
  } catch (e) {
    console.warn('Failed to save exercise:', e.message)
  }
}

export async function updateExerciseMeta(exercise) {
  const sk = exerciseSK(exercise.name)
  try {
    await docClient.send(new UpdateCommand({
      TableName: TABLE,
      Key: { PK: 'EXERCISE_LIB', SK: sk },
      // name is the immutable ID — only displayName changes on rename (see constants/exercises.js)
      UpdateExpression: 'SET displayName = :dn, muscleGroups = :mg, #fam = :fam, defaultRepRange = :rr, defaultSets = :ds, createdAt = if_not_exists(createdAt, :ca)',
      ExpressionAttributeNames: { '#fam': 'family' },
      ExpressionAttributeValues: {
        ':dn': exercise.displayName,
        ':mg': exercise.muscleGroups,
        ':fam': exercise.family ?? null,
        ':rr': exercise.defaultRepRange ?? null,
        ':ds': exercise.defaultSets ?? null,
        ':ca': new Date().toISOString().split('T')[0],
      },
    }))
  } catch (e) {
    console.warn('Failed to update exercise meta:', e.message)
  }
}

export async function deleteExercise(exerciseName) {
  try {
    await docClient.send(new DeleteCommand({
      TableName: TABLE,
      Key: { PK: 'EXERCISE_LIB', SK: exerciseSK(exerciseName) },
    }))
  } catch (e) {
    console.warn('Failed to delete exercise:', e.message)
  }
}

// --- Exercise History ---

// Remove a specific history entry from an exercise's history array.
// For plan exercises: match by date + sessionType + slotIndex.
// For supplemental exercises: match by date + sessionType + supplemental flag.
export async function removeExerciseHistoryEntry(exerciseName, { date, sessionType, slotIndex, supplemental }) {
  const sk = exerciseSK(exerciseName)
  try {
    const response = await docClient.send(new GetCommand({
      TableName: TABLE,
      Key: { PK: 'EXERCISE_LIB', SK: sk },
    }))
    const exercise = response.Item
    if (!exercise?.history?.length) return

    const filtered = exercise.history.filter(h =>
      !(h.date === date && h.sessionType === sessionType &&
        (supplemental ? h.supplemental : h.slotIndex === slotIndex))
    )
    if (filtered.length === exercise.history.length) return // nothing to remove

    await docClient.send(new UpdateCommand({
      TableName: TABLE,
      Key: { PK: 'EXERCISE_LIB', SK: sk },
      UpdateExpression: 'SET history = :history',
      ExpressionAttributeValues: { ':history': filtered },
    }))
  } catch (e) {
    console.warn('Failed to remove exercise history entry:', e.message)
  }
}

export async function updateExerciseHistory(exerciseName, historyEntry) {
  const sk = exerciseSK(exerciseName)
  try {
    const response = await docClient.send(new GetCommand({
      TableName: TABLE,
      Key: { PK: 'EXERCISE_LIB', SK: sk },
    }))
    const exercise = response.Item
    if (!exercise) return

    // Remove existing entry for same date+sessionType+(slotIndex or supplemental)
    let history = (exercise.history || []).filter(h =>
      !(h.date === historyEntry.date && h.sessionType === historyEntry.sessionType &&
        (historyEntry.supplemental ? h.supplemental : h.slotIndex === historyEntry.slotIndex))
    )

    // Prepend new entry, cap at 20
    history = [historyEntry, ...history].slice(0, 20)

    await docClient.send(new UpdateCommand({
      TableName: TABLE,
      Key: { PK: 'EXERCISE_LIB', SK: sk },
      UpdateExpression: 'SET history = :history',
      ExpressionAttributeValues: { ':history': history },
    }))
  } catch (e) {
    console.warn('Failed to update exercise history:', e.message)
  }
}

/**
 * One-time backfill: reads all sessions from DynamoDB and populates exercise history.
 * Call from browser console: import('/src/lib/dynamodb.js').then(m => m.backfillExerciseHistory())
 */
export async function backfillExerciseHistory() {
  const sessionTypes = ['lower-a', 'upper-a', 'lower-b', 'upper-b']
  let totalUpdates = 0

  for (const st of sessionTypes) {
    const sessions = await getRecentSessions(st, 50)
    for (const session of sessions) {
      if (!session.exercises) continue
      for (let i = 0; i < session.exercises.length; i++) {
        const ex = session.exercises[i]
        if (!ex.sets || ex.sets.length === 0) continue
        const exerciseName = ex.swappedName || ex.name
        const historyEntry = {
          date: session.date,
          sessionType: st,
          slotIndex: i,
          sets: ex.sets,
          weightUnit: ex.weightUnit || 'lbs',
        }
        await updateExerciseHistory(exerciseName, historyEntry)
        totalUpdates++
        console.log(`Backfilled: ${exerciseName} (${st} / ${session.date})`)
      }
    }
  }
  console.log(`Backfill complete. ${totalUpdates} exercise history entries updated.`)
}

// --- Core Routines ---

export async function getCoreRoutines() {
  try {
    const response = await docClient.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': 'CORE_ROUTINE' },
    }))
    return response.Items || []
  } catch (e) {
    console.warn('Failed to load core routines:', e.message)
    return []
  }
}

export async function putCoreRoutine(routine) {
  const item = {
    PK: 'CORE_ROUTINE',
    SK: `ROUTINE#${routine.id}`,
    ...routine,
  }
  try {
    await docClient.send(new PutCommand({ TableName: TABLE, Item: item }))
  } catch (e) {
    console.warn('Failed to save core routine:', e.message)
  }
}

// --- Core / Interval Routine Completions ---
// (Core workouts = interval workouts — the timed routines, not the main lifting sessions.)

export async function recordCoreRoutineCompletion(routineId, date) {
  const item = {
    PK: 'CORE_ROUTINE_COMPLETION',
    SK: `ROUTINE#${routineId}#DATE#${date}`,
    routineId,
    date,
  }
  try {
    await docClient.send(new PutCommand({ TableName: TABLE, Item: item }))
  } catch (e) {
    console.warn('Failed to record routine completion:', e.message)
    queueWrite('recordCoreRoutineCompletion', [routineId, date])
  }
}

export async function getCoreRoutineCompletions() {
  try {
    const response = await docClient.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': 'CORE_ROUTINE_COMPLETION' },
    }))
    return response.Items || []
  } catch (e) {
    console.warn('Failed to load routine completions:', e.message)
    return []
  }
}

/**
 * Flush any queued writes from offline usage.
 * Call this when the app detects it's back online.
 */
export async function flushWriteQueue() {
  const { getWriteQueue, clearWriteQueue } = await import('./offlineCache')
  const queue = getWriteQueue()
  if (queue.length === 0) return

  const actions = { putSession, updateSessionField, updateSessionExercises, deleteSession, putBodyweight, deleteBodyweight, put531Config, recordCoreRoutineCompletion }

  for (const entry of queue) {
    try {
      await actions[entry.action](...entry.args)
    } catch (e) {
      console.error('Failed to flush queued write:', e)
      return // stop flushing on failure, try again later
    }
  }
  clearWriteQueue()
  console.log(`Flushed ${queue.length} queued writes`)
}
