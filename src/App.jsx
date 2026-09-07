import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppProvider, useApp } from './store/AppStore'
import AppHeader from './components/AppHeader'
import Dashboard from './screens/Dashboard'
import GoalIntake from './screens/GoalIntake'
import ConfirmPlan from './screens/ConfirmPlan'
import InvestmentPlan from './screens/InvestmentPlan'
import TermAndAmount from './screens/TermAndAmount'
import PortfolioInsights from './screens/PortfolioInsights'

/** Sends the user back to the last screen that can produce the missing state. */
function Require({ has, redirect, children }) {
  const location = useLocation()
  if (!has) return <Navigate to={redirect} replace state={{ from: location.pathname }} />
  return children
}

function Flow() {
  const { profileComplete, profileConfirmed, selectedFund, plan } = useApp()

  return (
    <>
      <AppHeader />
      <main className="main">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/chat" element={<GoalIntake />} />
          <Route
            path="/confirm"
            element={
              <Require has={profileComplete} redirect="/chat">
                <ConfirmPlan />
              </Require>
            }
          />
          <Route
            path="/allocation"
            element={
              <Require has={profileConfirmed} redirect="/confirm">
                <InvestmentPlan />
              </Require>
            }
          />
          <Route
            path="/plan"
            element={
              <Require has={selectedFund} redirect="/allocation">
                <TermAndAmount />
              </Require>
            }
          />
          <Route
            path="/insights"
            element={
              <Require has={plan.termYears && selectedFund} redirect="/plan">
                <PortfolioInsights />
              </Require>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  )
}

export default function App() {
  return (
    <AppProvider>
      <Flow />
    </AppProvider>
  )
}
