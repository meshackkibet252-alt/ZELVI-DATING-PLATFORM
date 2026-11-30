
import { useEffect, useState } from 'react'
import { apiRequest } from './lib/api'
import './Settings.css'

type Gender =
  | 'MALE'
  | 'FEMALE'
  | 'NON_BINARY'
  | 'PREFER_NOT_TO_SAY'

type RelationshipIntent = 'DATING' | 'FRIENDSHIP' | 'BOTH'

type SettingsResponse = {
  profile: {
    gender: Gender | null
    showGender: boolean
    relationshipIntent: RelationshipIntent
  } | null
  preferences: {
    minimumAge: number
    maximumAge: number
    preferredGenders: Gender[]
    preferredCountries: string[]
    excludedCountries: string[]
    preferredInterests: string[]
  }
}

const genderOptions: { value: Gender; label: string }[] = [
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'NON_BINARY', label: 'Non-binary' },
  { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say' },
]

function Settings() {
  const [settings, setSettings] = useState<SettingsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [minimumAge, setMinimumAge] = useState(18)
  const [maximumAge, setMaximumAge] = useState(99)
  const [gender, setGender] = useState<Gender | ''>('')
  const [showGender, setShowGender] = useState(true)
  const [relationshipIntent, setRelationshipIntent] =
    useState<RelationshipIntent>('BOTH')
  const [preferredGenders, setPreferredGenders] = useState<Gender[]>([])
  const [preferredCountries, setPreferredCountries] = useState('')
  const [excludedCountries, setExcludedCountries] = useState('')
  const [preferredInterests, setPreferredInterests] = useState('')

  useEffect(() => {
    let cancelled = false

    async function loadSettings() {
      setLoading(true)
      setError('')

      try {
        const response = await apiRequest<SettingsResponse>(
          '/api/preferences/me',
        )

        if (cancelled) return

        setSettings(response)
        setMinimumAge(response.preferences.minimumAge ?? 18)
        setMaximumAge(response.preferences.maximumAge ?? 99)
        setGender(response.profile?.gender ?? '')
        setShowGender(response.profile?.showGender ?? true)
        setRelationshipIntent(
          response.profile?.relationshipIntent ?? 'BOTH',
        )
        setPreferredGenders(response.preferences.preferredGenders ?? [])
        setPreferredCountries(
          (response.preferences.preferredCountries ?? []).join(', '),
        )
        setExcludedCountries(
          (response.preferences.excludedCountries ?? []).join(', '),
        )
        setPreferredInterests(
          (response.preferences.preferredInterests ?? []).join(', '),
        )
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load your settings.',
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadSettings()

    return () => {
      cancelled = true
    }
  }, [])

  function togglePreferredGender(value: Gender) {
    setPreferredGenders(current =>
      current.includes(value)
        ? current.filter(item => item !== value)
        : [...current, value],
    )
  }

  async function saveSettings() {
    if (minimumAge > maximumAge) {
      setError('Minimum age cannot exceed maximum age.')
      return
    }

    const splitValues = (value: string) =>
      value.split(',').map(item => item.trim()).filter(Boolean)

    const countries = (value: string) =>
      splitValues(value).map(item => item.toUpperCase())

    const preferred = countries(preferredCountries)
    const excluded = countries(excludedCountries)

    if (
      [...preferred, ...excluded].some(
        item => !/^[A-Z]{2}$/.test(item),
      )
    ) {
      setError('Countries must use two-letter country codes, e.g. KE, US, GB.')
      return
    }

    if (preferred.some(country => excluded.includes(country))) {
      setError('A country cannot be both preferred and excluded.')
      return
    }

    const interests = splitValues(preferredInterests)

    if (interests.some(item => item.length > 30) || interests.length > 20) {
      setError('Use up to 20 interests, each no longer than 30 characters.')
      return
    }

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const response = await apiRequest<SettingsResponse>(
        '/api/preferences/me',
        {
          method: 'PATCH',
          body: JSON.stringify({
            gender: gender || null,
            showGender,
            relationshipIntent,
            minimumAge,
            maximumAge,
            preferredGenders,
            preferredCountries: preferred,
            excludedCountries: excluded,
            preferredInterests: interests,
          }),
        },
      )

      setSettings(response)
      setSuccess('Your settings have been saved successfully.')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to save your settings.',
      )
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <section className="settings-section">
        <div className="settings-state">Loading your settings...</div>
      </section>
    )
  }

  if (!settings) {
    return (
      <section className="settings-section">
        <div className="settings-error" role="alert">{error}</div>
        <button className="settings-save-button" onClick={() => window.location.reload()}>
          Try again
        </button>
      </section>
    )
  }

  return (
    <section className="settings-section">
      <div className="settings-heading">
        <span className="panel-eyebrow">YOUR ACCOUNT</span>
        <h1>Account settings</h1>
        <p>Manage your discovery preferences and how people see you.</p>
      </div>

      {error && <div className="settings-error" role="alert">{error}</div>}
      {success && <div className="settings-success" role="status">{success}</div>}

      <div className="settings-card">
        <div className="settings-card-heading">
          <span>♡</span>
          <div>
            <h2>Connection preferences</h2>
            <p>Choose the kind of connections you are interested in.</p>
          </div>
        </div>

        <label className="settings-label" htmlFor="relationshipIntent">
          Relationship intention
        </label>
        <select
          id="relationshipIntent"
          value={relationshipIntent}
          onChange={event =>
            setRelationshipIntent(event.target.value as RelationshipIntent)
          }
        >
          <option value="DATING">Dating</option>
          <option value="FRIENDSHIP">Friendship</option>
          <option value="BOTH">Both</option>
        </select>
      </div>

      <div className="settings-card">
        <div className="settings-card-heading">
          <span>⌖</span>
          <div>
            <h2>Age preferences</h2>
            <p>Choose the age range you want to discover.</p>
          </div>
        </div>

        <div className="settings-two-columns">
          <div>
            <label className="settings-label" htmlFor="minimumAge">
              Minimum age
            </label>
            <input
              id="minimumAge"
              type="number"
              min="18"
              max="99"
              value={minimumAge}
              onChange={event => setMinimumAge(Number(event.target.value))}
            />
          </div>
          <div>
            <label className="settings-label" htmlFor="maximumAge">
              Maximum age
            </label>
            <input
              id="maximumAge"
              type="number"
              min="18"
              max="99"
              value={maximumAge}
              onChange={event => setMaximumAge(Number(event.target.value))}
            />
          </div>
        </div>
      </div>

      <div className="settings-card">
        <div className="settings-card-heading">
          <span>♙</span>
          <div>
            <h2>Gender and visibility</h2>
            <p>Manage your profile gender information.</p>
          </div>
        </div>

        <label className="settings-label" htmlFor="gender">
          Your gender
        </label>
        <select
          id="gender"
          value={gender}
          onChange={event => setGender(event.target.value as Gender | '')}
        >
          <option value="">Not specified</option>
          {genderOptions.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <label className="settings-checkbox">
          <input
            type="checkbox"
            checked={showGender}
            onChange={event => setShowGender(event.target.checked)}
          />
          Show my gender on my profile
        </label>

        <div className="settings-divider" />

        <h3>Preferred genders</h3>
        <p className="settings-description">
          Select the genders you would like to discover. Leave all unchecked
          if you do not want to filter by gender.
        </p>

        <div className="settings-options">
          {genderOptions.map(option => (
            <label className="settings-checkbox" key={option.value}>
              <input
                type="checkbox"
                checked={preferredGenders.includes(option.value)}
                onChange={() => togglePreferredGender(option.value)}
              />
              {option.label}
            </label>
          ))}
        </div>
      </div>

      <div className="settings-card">
        <div className="settings-card-heading">
          <span>🌍</span>
          <div>
            <h2>Location preferences</h2>
            <p>Choose countries to include or exclude from discovery.</p>
          </div>
        </div>

        <label className="settings-label" htmlFor="preferredCountries">
          Preferred countries
        </label>
        <input
          id="preferredCountries"
          value={preferredCountries}
          onChange={event => setPreferredCountries(event.target.value)}
          placeholder="KE, US, GB"
        />

        <label className="settings-label" htmlFor="excludedCountries">
          Excluded countries
        </label>
        <input
          id="excludedCountries"
          value={excludedCountries}
          onChange={event => setExcludedCountries(event.target.value)}
          placeholder="Enter country codes separated by commas"
        />
        <p className="settings-description">
          Use two-letter country codes separated by commas, for example KE, US, GB.
        </p>
      </div>

      <div className="settings-card">
        <div className="settings-card-heading">
          <span>✦</span>
          <div>
            <h2>Interests</h2>
            <p>Discover people who share your interests.</p>
          </div>
        </div>

        <label className="settings-label" htmlFor="preferredInterests">
          Preferred interests
        </label>
        <input
          id="preferredInterests"
          value={preferredInterests}
          onChange={event => setPreferredInterests(event.target.value)}
          placeholder="Music, Travel, Technology"
        />
        <p className="settings-description">
          Separate interests with commas. You can add up to 20.
        </p>
      </div>

      <div className="settings-save-area">
        <button
          className="settings-save-button"
          onClick={saveSettings}
          disabled={saving}
        >
          {saving ? 'Saving...' : 'Save settings'}
        </button>
      </div>
    </section>
  )
}

export default Settings
