import { Routes, Route } from 'react-router-dom'
import FundingSignupWizard from './components/FundingSignupWizard'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<FundingSignupWizard />} />
    </Routes>
  )
}
