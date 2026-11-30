import { useEffect, useState } from 'react'
import { useAuth } from './lib/AuthContext'
import { apiRequest } from './lib/api'
import ProfileSetup from './ProfileSetup'
import Messages from './Messages'
import './Dashboard.css'
type DashboardSection =
  | 'overview'
  | 'discover'
  | 'likes'
  | 'messages'
  | 'connections'
  | 'profile'
  | 'settings'
type RelationshipIntent = 'DATING' | 'FRIENDSHIP'
type IntentFilter = 'ALL' | RelationshipIntent
type DiscoveryProfile = {
  id: string
  displayName: string
  age: number
  country: string | null
  countryCode: string | null
  city: string | null
  bio: string | null
  interests: string[]
  relationshipIntent: string
  compatibleIntents: RelationshipIntent[]
  gender: string | null
  photo: {
    id: string
    secureUrl: string
    isPrimary: boolean
  } | null
}
type DiscoveryResponse =
  | DiscoveryProfile[]
  | { profiles?: DiscoveryProfile[] }
type LikeResponse = {
  liked: boolean
  matched: boolean
  message?: string
}
type LikeProfile = {
  id: string
  displayName: string
  country: string | null
  countryCode: string | null
  city: string | null
  photos: {
    id: string
    secureUrl: string
  }[]
}
type LikeItem = {
  id: string
  intent: RelationshipIntent
  createdAt: string
  matched: boolean
  profile: LikeProfile
}
type LikesResponse = {
  received: LikeItem[]
  sent: LikeItem[]
  counts: {
    received: number
    sent: number
  }
}
type MatchProfile = {
  id: string
  displayName: string
  country: string | null
  countryCode: string | null
  city: string | null
  photos: {
    id: string
    secureUrl: string
  }[]
}
type MatchItem = {
  id: string
  intent: RelationshipIntent
  createdAt: string
  profile: MatchProfile
}
type MatchesResponse = {
  matches: MatchItem[]
  count: number
}
function Dashboard() {
  const { user, profile, logout } = useAuth()
  const [activeSection, setActiveSection] =
    useState<DashboardSection>('overview')
  const [profiles, setProfiles] = useState<DiscoveryProfile[]>([])
  const [receivedLikes, setReceivedLikes] = useState<LikeItem[]>([])
  const [sentLikes, setSentLikes] = useState<LikeItem[]>([])
  const [likesTab, setLikesTab] = useState<'received' | 'sent'>('received')
  const [loadingLikes, setLoadingLikes] = useState(false)
  const [likesError, setLikesError] = useState('')
  const [matches, setMatches] = useState<MatchItem[]>([])
  const [loadingMatches, setLoadingMatches] = useState(false)
  const [matchesError, setMatchesError] = useState('')
  const [selectedIntent, setSelectedIntent] =
    useState<IntentFilter>('ALL')
  const [loadingProfiles, setLoadingProfiles] = useState(false)
  const [discoveryError, setDiscoveryError] = useState('')
  const [likingProfile, setLikingProfile] = useState<string | null>(null)
  const [discoveryMessage, setDiscoveryMessage] = useState('')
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
  useEffect(() => {
    if (activeSection !== 'discover') return
    let cancelled = false
    async function loadProfiles() {
      setLoadingProfiles(true)
      setDiscoveryError('')
      setDiscoveryMessage('')
      try {
        const query =
          selectedIntent === 'ALL' ? '' : `?intent=${selectedIntent}`
        const response = await apiRequest<DiscoveryResponse>(
          `/api/discovery/profiles${query}`,
        )
        const loadedProfiles = Array.isArray(response)
          ? response
          : response.profiles || []
        if (!cancelled) {
          setProfiles(loadedProfiles)
        }
      } catch (error) {
        if (!cancelled) {
          setDiscoveryError(
            error instanceof Error
              ? error.message
              : 'Unable to load profiles. Please try again.',
          )
        }
      } finally {
        if (!cancelled) {
          setLoadingProfiles(false)
        }
      }
    }
    void loadProfiles()
    return () => {
      cancelled = true
    }
  }, [activeSection, selectedIntent])
  useEffect(() => {
    if (activeSection !== 'likes') return
    let cancelled = false
    async function loadLikes() {
      setLoadingLikes(true)
      setLikesError('')
      try {
        const response = await apiRequest<LikesResponse>(
          '/api/matching/likes',
        )
        if (!cancelled) {
          setReceivedLikes(response.received || [])
          setSentLikes(response.sent || [])
        }
      } catch (error) {
        if (!cancelled) {
          setLikesError(
            error instanceof Error
              ? error.message
              : 'Unable to load likes.',
          )
        }
      } finally {
        if (!cancelled) {
          setLoadingLikes(false)
        }
      }
    }
    void loadLikes()
    return () => {
      cancelled = true
    }
  }, [activeSection])
  useEffect(() => {
    if (activeSection !== 'connections') return
    let cancelled = false
    async function loadMatches() {
      setLoadingMatches(true)
      setMatchesError('')
      try {
        const response = await apiRequest<MatchesResponse>(
          '/api/matching/matches',
        )
        if (!cancelled) {
          setMatches(response.matches || [])
        }
      } catch (error) {
        if (!cancelled) {
          setMatchesError(
            error instanceof Error
              ? error.message
              : 'Unable to load your connections.',
          )
        }
      } finally {
        if (!cancelled) {
          setLoadingMatches(false)
        }
      }
    }
    void loadMatches()
    return () => {
      cancelled = true
    }
  }, [activeSection])
  async function handleLike(
    member: DiscoveryProfile,
    intent: RelationshipIntent,
  ) {
    if (likingProfile) return
    setLikingProfile(member.id)
    setDiscoveryError('')
    setDiscoveryMessage('')
    try {
      const response = await apiRequest<LikeResponse>(
        '/api/matching/like',
        {
          method: 'POST',
          body: JSON.stringify({
            profileId: member.id,
            intent,
          }),
        },
      )
      setProfiles(current =>
        current.filter(item => item.id !== member.id),
      )
      setDiscoveryMessage(
        response.matched
          ? `It's a match! You and ${member.displayName} liked each other.`
          : response.message || `Your like was sent to ${member.displayName}.`,
      )
    } catch (error) {
      setDiscoveryError(
        error instanceof Error
          ? error.message
          : 'Unable to send your like. Please try again.',
      )
    } finally {
      setLikingProfile(null)
    }
  }
  const currentLikes =
    likesTab === 'received' ? receivedLikes : sentLikes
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
              className={activeSection === item.id ? 'active' : ''}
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
            <span>⇥</span>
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
                    : activeSection === 'settings'
                      ? 'Settings'
                      : activeSection === 'connections'
                        ? 'Your connections'
                        : 'Your messages')}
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
                <button onClick={() => setActiveSection('discover')}>
                  Discover people <span>→</span>
                </button>
              </div>
              <div className="welcome-decoration">♡</div>
            </section>
            <section className="dashboard-stats">
              <article>
                <span className="stat-icon">♡</span>
                <div>
                  <strong>{receivedLikes.length}</strong>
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
                    <span className="panel-eyebrow">YOUR PRESENCE</span>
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
                <button onClick={() => setActiveSection('profile')}>
                  Complete profile →
                </button>
              </article>
              <article className="dashboard-panel getting-started">
                <span className="panel-eyebrow">YOUR NEXT STEP</span>
                <h3>Make your first connection.</h3>
                <p>
                  Explore the ZELVI community and meet people
                  who share your interests.
                </p>
                <button onClick={() => setActiveSection('discover')}>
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
        {activeSection === 'discover' && (
          <section className="discovery-section">
            <div className="discovery-heading">
              <div>
                <span className="panel-eyebrow">MEET YOUR COMMUNITY</span>
                <h1>Discover people</h1>
                <p>
                  Explore people who share your interests and
                  are open to meaningful connections.
                </p>
              </div>
            </div>
            <div className="discovery-filters">
              <button
                className={selectedIntent === 'ALL' ? 'active' : ''}
                onClick={() => setSelectedIntent('ALL')}
              >
                Everyone
              </button>
              <button
                className={selectedIntent === 'DATING' ? 'active' : ''}
                onClick={() => setSelectedIntent('DATING')}
              >
                ♡ Dating
              </button>
              <button
                className={selectedIntent === 'FRIENDSHIP' ? 'active' : ''}
                onClick={() => setSelectedIntent('FRIENDSHIP')}
              >
                ♧ Friendship
              </button>
            </div>
            {discoveryMessage && (
              <div className="discovery-success" role="status">
                {discoveryMessage}
                <button
                  onClick={() => setDiscoveryMessage('')}
                  aria-label="Dismiss message"
                >
                  ×
                </button>
              </div>
            )}
            {discoveryError && (
              <div className="discovery-error" role="alert">
                {discoveryError}
                <button
                  onClick={() => setDiscoveryError('')}
                  aria-label="Dismiss error"
                >
                  ×
                </button>
              </div>
            )}
            {loadingProfiles && (
              <div className="discovery-state">
                <div className="discovery-spinner" />
                <h3>Finding people for you...</h3>
                <p>Please wait while we load compatible profiles.</p>
              </div>
            )}
            {!loadingProfiles && !discoveryError && profiles.length === 0 && (
              <div className="discovery-state">
                <div className="discovery-empty-icon">♡</div>
                <h3>No profiles to show right now</h3>
                <p>
                  There are no available profiles matching these
                  preferences at the moment. Check back soon.
                </p>
                <button
                  onClick={() => setSelectedIntent('ALL')}
                  className="discovery-retry-button"
                >
                  Explore everyone
                </button>
              </div>
            )}
            {!loadingProfiles && profiles.length > 0 && (
              <div className="discovery-grid">
                {profiles.map(member => (
                  <article className="discovery-card" key={member.id}>
                    <div className="discovery-photo">
                      {member.photo?.secureUrl ? (
                        <img
                          src={member.photo.secureUrl}
                          alt={`${member.displayName}'s profile`}
                          loading="lazy"
                        />
                      ) : (
                        <div className="discovery-photo-placeholder">
                          {member.displayName.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span className="discovery-age">
                        {member.age}
                      </span>
                    </div>
                    <div className="discovery-card-content">
                      <h3>{member.displayName}</h3>
                      {(member.city || member.country) && (
                        <p className="discovery-location">
                          <span>⌖</span>
                          {[member.city, member.country]
                            .filter(Boolean)
                            .join(', ')}
                        </p>
                      )}
                      {member.bio && (
                        <p className="discovery-bio">{member.bio}</p>
                      )}
                      {member.interests.length > 0 && (
                        <div className="discovery-interests">
                          {member.interests.slice(0, 5).map(interest => (
                            <span key={interest}>{interest}</span>
                          ))}
                        </div>
                      )}
                      <div className="discovery-actions">
                        {member.compatibleIntents.includes('DATING') && (
                          <button
                            className="discovery-like-button"
                            disabled={likingProfile !== null}
                            onClick={() => handleLike(member, 'DATING')}
                          >
                            {likingProfile === member.id
                              ? 'Sending...'
                              : '♡ Like'}
                          </button>
                        )}
                        {member.compatibleIntents.includes('FRIENDSHIP') && (
                          <button
                            className="discovery-friend-button"
                            disabled={likingProfile !== null}
                            onClick={() => handleLike(member, 'FRIENDSHIP')}
                          >
                            ♧ Friend
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
        {activeSection === 'likes' && (
          <section className="discovery-section">
            <div className="discovery-heading">
              <div>
                <span className="panel-eyebrow">YOUR CONNECTIONS</span>
                <h1>Your likes</h1>
                <p>
                  See who likes you and the people you have liked.
                </p>
              </div>
            </div>
            <div className="discovery-filters">
              <button
                className={likesTab === 'received' ? 'active' : ''}
                onClick={() => setLikesTab('received')}
              >
                Received ({receivedLikes.length})
              </button>
              <button
                className={likesTab === 'sent' ? 'active' : ''}
                onClick={() => setLikesTab('sent')}
              >
                Sent ({sentLikes.length})
              </button>
            </div>
            {loadingLikes && (
              <div className="discovery-state">
                <div className="discovery-spinner" />
                <h3>Loading likes...</h3>
              </div>
            )}
            {likesError && (
              <div className="discovery-error" role="alert">
                {likesError}
              </div>
            )}
            {!loadingLikes && !likesError && currentLikes.length === 0 && (
              <div className="discovery-state">
                <div className="discovery-empty-icon">♡</div>
                <h3>
                  {likesTab === 'received'
                    ? 'No likes received yet'
                    : 'You have not liked anyone yet'}
                </h3>
                <p>
                  {likesTab === 'received'
                    ? 'When someone likes your profile, they will appear here.'
                    : 'Discover people and send them a like.'}
                </p>
                <button
                  className="discovery-retry-button"
                  onClick={() => setActiveSection('discover')}
                >
                  Discover people
                </button>
              </div>
            )}
            {!loadingLikes && !likesError && currentLikes.length > 0 && (
              <div className="discovery-grid">
                {currentLikes.map(item => (
                  <article className="discovery-card" key={item.id}>
                    <div className="discovery-photo">
                      {item.profile.photos?.[0]?.secureUrl ? (
                        <img
                          src={item.profile.photos[0].secureUrl}
                          alt={item.profile.displayName}
                          loading="lazy"
                        />
                      ) : (
                        <div className="discovery-photo-placeholder">
                          {item.profile.displayName.charAt(0).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="discovery-card-content">
                      <h3>{item.profile.displayName}</h3>
                      <p className="discovery-location">
                        {[item.profile.city, item.profile.country]
                          .filter(Boolean)
                          .join(', ') || 'Location not provided'}
                      </p>
                      <p>
                        {item.intent === 'DATING' ? '♡ Dating' : '♧ Friendship'}
                      </p>
                      {item.matched && (
                        <div className="discovery-success">
                          It's a match!
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
        {activeSection === 'profile' && (
          <ProfileSetup />
        )}
        {activeSection === 'messages' && <Messages />}
        {activeSection === 'connections' && (
          <section className="discovery-section">
            <div className="discovery-heading">
              <div>
                <span className="panel-eyebrow">PEOPLE WHO CHOSE YOU TOO</span>
                <h1>Your connections</h1>
                <p>
                  Your mutual likes and meaningful connections are all here.
                </p>
              </div>
            </div>
            {loadingMatches && (
              <div className="discovery-state">
                <div className="discovery-spinner" />
                <h3>Loading your connections...</h3>
              </div>
            )}
            {matchesError && (
              <div className="discovery-error" role="alert">
                {matchesError}
              </div>
            )}
            {!loadingMatches && !matchesError && matches.length === 0 && (
              <div className="discovery-state">
                <div className="discovery-empty-icon">♧</div>
                <h3>No connections yet</h3>
                <p>
                  When someone you like likes you back, your match will appear here.
                </p>
                <button
                  className="discovery-retry-button"
                  onClick={() => setActiveSection('discover')}
                >
                  Discover people
                </button>
              </div>
            )}
            {!loadingMatches && matches.length > 0 && (
              <div className="discovery-grid">
                {matches.map(match => (
                  <article className="discovery-card" key={match.id}>
                    <div className="discovery-photo">
                      {match.profile.photos?.[0]?.secureUrl ? (
                        <img
                          src={match.profile.photos[0].secureUrl}
                          alt={`${match.profile.displayName}'s profile`}
                          loading="lazy"
                        />
                      ) : (
                        <div className="discovery-photo-placeholder">
                          {match.profile.displayName.charAt(0).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="discovery-card-content">
                      <h3>{match.profile.displayName}</h3>
                      <p className="discovery-location">
                        <span>⌖</span>
                        {[match.profile.city, match.profile.country]
                          .filter(Boolean)
                          .join(', ') || 'Location not provided'}
                      </p>
                      <p>
                        {match.intent === 'DATING' ? '♡ Dating match' : '♧ Friendship match'}
                      </p>
                      <p className="discovery-location">
                        Connected {new Date(match.createdAt).toLocaleDateString()}
                      </p>
                      <div className="discovery-actions">
                        <button
                          className="discovery-like-button"
                          onClick={() => setActiveSection('messages')}
                        >
                          ✉ Send a message
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
        {activeSection === 'settings' && (
          <section className="dashboard-placeholder">
            <span className="panel-eyebrow">COMING UP</span>
            <h1>Account settings</h1>
            <p>
              This section will be connected to your ZELVI
              account features as we build them.
            </p>
            <button onClick={() => setActiveSection('overview')}>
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





