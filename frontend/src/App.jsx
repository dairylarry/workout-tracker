import { useEffect } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { flushWriteQueue } from './lib/dynamodb'
import { ProgramProvider } from './context/ProgramContext'
import Home from './pages/Home'
import StartSession from './pages/StartSession'
import ActiveSession from './pages/ActiveSession'
import History from './pages/History'
import SessionDetail from './pages/SessionDetail'
import Plan from './pages/Plan'
import DoubleProgression from './pages/DoubleProgression'
import LogWeight from './pages/LogWeight'
import WeightList from './pages/WeightList'
import FiveThreeOneConfig from './pages/FiveThreeOneConfig'
import ManageWorkout from './pages/ManageWorkout'
import ManageWorkouts from './pages/ManageWorkouts'
import SyncOptions from './pages/SyncOptions'
import WorkoutEditor from './pages/WorkoutEditor'
import WorkoutView from './pages/WorkoutView'
import ManageTags from './pages/ManageTags'
import ExerciseLibrary from './pages/ExerciseLibrary'
import ExerciseDetail from './pages/ExerciseDetail'
import AudioTest from './pages/AudioTest'
import IntervalTimer from './pages/IntervalTimer'
import IntervalSelect from './pages/IntervalSelect'
import './styles/App.css'

export default function App() {
  useEffect(() => {
    flushWriteQueue()
    window.addEventListener('online', flushWriteQueue)
    return () => window.removeEventListener('online', flushWriteQueue)
  }, [])

  return (
    <ProgramProvider>
    <BrowserRouter basename="/workout-tracker">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/session/start" element={<StartSession />} />
        <Route path="/session/:sessionType/:date" element={<ActiveSession />} />
        <Route path="/history" element={<History />} />
        <Route path="/history/:sessionType/:date" element={<SessionDetail />} />
        <Route path="/plan" element={<Plan />} />
        <Route path="/progression" element={<DoubleProgression />} />
        <Route path="/weight" element={<LogWeight />} />
        <Route path="/weight/all" element={<WeightList />} />
        <Route path="/531" element={<FiveThreeOneConfig />} />
        <Route path="/manage" element={<ManageWorkout />} />
        <Route path="/manage/workouts" element={<ManageWorkouts />} />
        <Route path="/manage/workouts/:workoutId" element={<WorkoutView />} />
        <Route path="/manage/workouts/:workoutId/edit" element={<WorkoutEditor />} />
        <Route path="/sync" element={<SyncOptions />} />
        <Route path="/manage/tags" element={<ManageTags />} />
        <Route path="/manage/library" element={<ExerciseLibrary />} />
        <Route path="/manage/library/:name" element={<ExerciseDetail />} />
        <Route path="/audio-test" element={<AudioTest />} />
        <Route path="/interval" element={<IntervalTimer />} />
        <Route path="/interval/select" element={<IntervalSelect />} />
      </Routes>
    </BrowserRouter>
    </ProgramProvider>
  )
}
