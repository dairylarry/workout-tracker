import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { seedFromConfig, seedCoreRoutines } from '../context/ProgramContext'
import { reseedExerciseLibraryMetaOnly } from '../seeds/reseed'
import '../styles/ManageWorkout.css'

export default function SyncOptions() {
  const navigate = useNavigate()
  const [syncLibStatus, setSyncLibStatus] = useState(null)
  const [syncConfigStatus, setSyncConfigStatus] = useState(null) // null | 'confirm' | 'syncing' | 'done' | 'error'
  const [syncCoreStatus, setSyncCoreStatus] = useState(null)

  async function handleSyncLibrary() {
    setSyncLibStatus('syncing')
    try {
      await reseedExerciseLibraryMetaOnly()
      setSyncLibStatus('done')
      setTimeout(() => setSyncLibStatus(null), 2000)
    } catch (e) {
      console.error('Sync exercise library failed:', e)
      setSyncLibStatus('error')
      setTimeout(() => setSyncLibStatus(null), 3000)
    }
  }

  async function handleSyncCoreRoutines() {
    setSyncCoreStatus('syncing')
    try {
      await seedCoreRoutines()
      setSyncCoreStatus('done')
      setTimeout(() => setSyncCoreStatus(null), 2000)
    } catch (e) {
      console.error('Sync core routines failed:', e)
      setSyncCoreStatus('error')
      setTimeout(() => setSyncCoreStatus(null), 3000)
    }
  }

  async function handleSyncConfig() {
    setSyncConfigStatus('syncing')
    try {
      await seedFromConfig()
      setSyncConfigStatus('done')
      setTimeout(() => setSyncConfigStatus(null), 2000)
    } catch (e) {
      console.error('Sync program config failed:', e)
      setSyncConfigStatus('error')
      setTimeout(() => setSyncConfigStatus(null), 3000)
    }
  }

  return (
    <div className="manage-workout">
      <button className="back" onClick={() => navigate('/')}>← Back</button>
      <h2>Sync Options</h2>

      <div className="mw-sync-section">
        <button
          className="mw-sync-btn"
          onClick={handleSyncLibrary}
          disabled={syncLibStatus === 'syncing'}
        >
          {syncLibStatus === 'syncing' ? 'Syncing...' : syncLibStatus === 'done' ? 'Synced' : syncLibStatus === 'error' ? 'Failed — retry' : 'Sync Exercise Library'}
        </button>
        {syncConfigStatus === 'confirm' ? (
          <div className="mw-sync-confirm">
            <p className="mw-sync-warning">This will reset all subs to defaults from the seed config.</p>
            <div className="mw-sync-confirm-actions">
              <button className="mw-confirm-yes" onClick={() => { setSyncConfigStatus(null); handleSyncConfig() }}>Confirm</button>
              <button className="mw-confirm-no" onClick={() => setSyncConfigStatus(null)}>Cancel</button>
            </div>
          </div>
        ) : (
          <button
            className="mw-sync-btn"
            onClick={() => setSyncConfigStatus('confirm')}
            disabled={syncConfigStatus === 'syncing'}
          >
            {syncConfigStatus === 'syncing' ? 'Syncing...' : syncConfigStatus === 'done' ? 'Synced' : syncConfigStatus === 'error' ? 'Failed — retry' : 'Sync Program Config'}
          </button>
        )}
        <button
          className="mw-sync-btn"
          onClick={handleSyncCoreRoutines}
          disabled={syncCoreStatus === 'syncing'}
        >
          {syncCoreStatus === 'syncing' ? 'Syncing...' : syncCoreStatus === 'done' ? 'Synced' : syncCoreStatus === 'error' ? 'Failed — retry' : 'Sync Core Routines'}
        </button>
      </div>
    </div>
  )
}
