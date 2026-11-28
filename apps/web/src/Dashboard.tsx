import { useState } from 'react'
import { useAuth } from './lib/AuthContext'
import './Dashboard.css'

type DashboardSection =
  | 'overview'
  | 'discover'
  | 'likes'
  | 'messages'
  | 'connections'
  | 'profile'
  | 'settings'

function Dashboard() {
  const { user, profile, logout } = useAuth()
  const [activeSection, setActiveSection] =
    useState<DashboardSection>('overview')

  const displayName = profile?.displayName || user?.email || 'Member'

  const navigation: {
    id: DashboardSection
    label: string
    icon: string
  }[] = [
    { id: 'overview', label: 'Overview', icon: '⌂' },
    { id: 'discover', label: 'Discover people', icon: '◎' },
    { id: 'likes', label: 'Likes', icon: '♡' },
    { id: 'messages', label: 'Messages', icon: '✉' },
    { id: 'connections', label: 'Connections', icon: '♧' },
  ]

  return (
    <main className="zelvi-dashboard">
      <aside className="dashboard-sidebar">
        <a className="dashboard-logo" href="#">
          ZELVI<span>.</span>
        </a>

        <div className="sidebar-profile">
          <div className="profile-avatar">
            {displayName.charAt(0).toUpperCase()}
          </div>
          <div>
            <strong>{displayName}</strong>
            <span>Member account</span>
          </div>
        </div>

        <span className="sidebar-heading">MENU</span>

        <nav className="dashboard-navigation">
          {navigation.map(item => (
            <button
              key={item.id}
              className={
                activeSection === item.id ? 'active' : ''
              }
              onClick={() => setActiveSection(item.id)}
            >
              <span>{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <span className="sidebar-heading">ACCOUNT</span>

          <button
            className={activeSection === 'profile' ? 'active' : ''}
            onClick={() => setActiveSection('profile')}
          >
            <span>♙</span>
            My profile
          </button>

          <button
            className={activeSection === 'settings' ? 'active' : ''}
            onClick={() => setActiveSection('settings')}
          >
            <span>⚙</span>
            Settings
          </button>

          <button className="logout-button" onClick={logout}>
            <span>↗</span>
            Log out
          </button>
        </div>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-topbar">
          <div>
            <span className="dashboard-date">
              YOUR WORLD. YOUR PEOPLE.
            </span>
            <h2>
              {activeSection === 'overview'
                ? 'Your dashboard'
                : navigation.find(item => item.id === activeSection)?.label ||
                  (activeSection === 'profile'
                    ? 'My profile'
                    : 'Settings')}
            </h2>
          </div>

          <div className="topbar-actions">
            <button
              className="notification-button"
              aria-label="Notifications"
            >
              ♧
              <span />
            </button>

            <div className="topbar-avatar">
              {displayName.charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        {activeSection === 'overview' && (
          <>
            <section className="dashboard-welcome-card">
              <div>
                <span>WELCOME TO ZELVI</span>
                <h1>Hello, {displayName}.</h1>
                <p>
                  Every meaningful connection starts with
                  getting to know someone. Your journey begins here.
                </p>
                <button
                  onClick={() => setActiveSection('discover')}
                >
                  Discover people <span>→</span>
                </button>
              </div>

              <div className="welcome-decoration">♡</div>
            </section>

            <section className="dashboard-stats">
              <article>
                <span className="stat-icon">♡</span>
                <div>
                  <strong>—</strong>
                  <span>Likes received</span>
                </div>
              </article>

              <article>
                <span className="stat-icon">✉</span>
                <div>
                  <strong>—</strong>
                  <span>Messages</span>
                </div>
              </article>

              <article>
                <span className="stat-icon">♧</span>
                <div>
                  <strong>—</strong>
                  <span>Connections</span>
                </div>
              </article>
            </section>

            <section className="dashboard-content-grid">
              <article className="dashboard-panel profile-completion">
                <div className="panel-heading">
                  <div>
                    <span className="panel-eyebrow">
                      YOUR PRESENCE
                    </span>
                    <h3>Complete your profile</h3>
                  </div>
                  <span className="completion-icon">✦</span>
                </div>

                <p>
                  Give people a chance to discover the person
                  behind your profile.
                </p>

                <div className="completion-track">
                  <span />
                </div>

                <button
                  onClick={() => setActiveSection('profile')}
                >
                  Complete profile →
                </button>
              </article>

              <article className="dashboard-panel getting-started">
                <span className="panel-eyebrow">
                  YOUR NEXT STEP
                </span>
                <h3>Make your first connection.</h3>
                <p>
                  Explore the ZELVI community and meet people
                  who share your interests.
                </p>
                <button
                  onClick={() => setActiveSection('discover')}
                >
                  Start discovering →
                </button>
              </article>
            </section>

            <section className="dashboard-bottom-panel">
              <span className="panel-eyebrow">
                A WORLD OF POSSIBILITIES
              </span>
              <h3>Your next meaningful connection could start today.</h3>
              <p>
                Be yourself, explore new perspectives and
                connect respectfully.
              </p>
            </section>
          </>
        )}

        {activeSection !== 'overview' && (
          <section className="dashboard-placeholder">
            <span className="panel-eyebrow">COMING UP</span>
            <h1>
              {activeSection === 'discover' && 'Discover people'}
              {activeSection === 'likes' && 'Your likes'}
              {activeSection === 'messages' && 'Your messages'}
              {activeSection === 'connections' && 'Your connections'}
              {activeSection === 'profile' && 'Your profile'}
              {activeSection === 'settings' && 'Account settings'}
            </h1>
            <p>
              This section will be connected to your ZELVI
              account features as we build them.
            </p>
            <button
              onClick={() => setActiveSection('overview')}
            >
              ← Back to overview
            </button>
          </section>
        )}

        <footer className="dashboard-footer">
          <span>© 2026 ZELVI. All rights reserved.</span>
          <span>Find your people.</span>
        </footer>
      </section>
    </main>
  )
}

export default Dashboard