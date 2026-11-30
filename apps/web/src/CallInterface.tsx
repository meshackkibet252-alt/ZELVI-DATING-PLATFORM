import { useEffect, useRef, useState } from 'react'
import { Room, RoomEvent } from 'livekit-client'
import { apiRequest } from './lib/api'
import './CallInterface.css'
interface CallCredentials {
  callId: string
  type: 'VOICE' | 'VIDEO'
  status: string
  roomName: string
  serverUrl: string
  participantToken: string
}
interface CallInterfaceProps {
  call: CallCredentials
  onEnd: () => void
}
export default function CallInterface({
  call,
  onEnd,
}: CallInterfaceProps) {
  const roomRef = useRef<Room | null>(null)
  const localVideoRef = useRef<HTMLDivElement>(null)
  const remoteVideoRef = useRef<HTMLDivElement>(null)
  const [connecting, setConnecting] = useState(true)
  const [connected, setConnected] = useState(false)
  const [muted, setMuted] = useState(false)
  const [cameraEnabled, setCameraEnabled] = useState(call.type === 'VIDEO')
  const [error, setError] = useState('')
  useEffect(() => {
    let cancelled = false
    const room = new Room({ adaptiveStream: true, dynacast: true })
    roomRef.current = room
    room.on(RoomEvent.TrackSubscribed, (track) => {
      const element = track.attach()
      if (element instanceof HTMLVideoElement) {
        element.autoplay = true
        element.playsInline = true
      }
      remoteVideoRef.current?.appendChild(element)
    })
    room.on(RoomEvent.TrackUnsubscribed, (track) => {
      track.detach().forEach((element) => element.remove())
    })
    room.on(RoomEvent.Disconnected, () => {
      if (!cancelled) setConnected(false)
    })
    async function connect() {
      try {
        await room.connect(call.serverUrl, call.participantToken)
        if (cancelled) {
          await room.disconnect()
          return
        }
        await room.localParticipant.setMicrophoneEnabled(true)
        if (call.type === 'VIDEO') {
          await room.localParticipant.setCameraEnabled(true)
        }
        if (cancelled) {
          await room.disconnect()
          return
        }
        room.localParticipant.videoTrackPublications.forEach((publication) => {
          if (!publication.track) return
          const element = publication.track.attach()
          if (element instanceof HTMLVideoElement) {
            element.autoplay = true
            element.playsInline = true
          }
          localVideoRef.current?.appendChild(element)
        })
        setConnected(true)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to connect to the call.')
        }
      } finally {
        if (!cancelled) setConnecting(false)
      }
    }
    void connect()
    return () => {
      cancelled = true
      room.removeAllListeners()
      void room.disconnect()
      if (roomRef.current === room) roomRef.current = null
    }
  }, [call.callId, call.serverUrl, call.participantToken, call.type])
  async function toggleMicrophone() {
    const room = roomRef.current
    if (!room) return
    try {
      const nextMuted = !muted
      await room.localParticipant.setMicrophoneEnabled(!nextMuted)
      setMuted(nextMuted)
    } catch {
      setError('Unable to change microphone settings.')
    }
  }
  async function toggleCamera() {
    const room = roomRef.current
    if (!room || call.type !== 'VIDEO') return
    try {
      const nextEnabled = !cameraEnabled
      await room.localParticipant.setCameraEnabled(nextEnabled)
      setCameraEnabled(nextEnabled)
    } catch {
      setError('Unable to change camera settings.')
    }
  }
  async function endCall() {
    try {
      await apiRequest(
        `/api/calls/${encodeURIComponent(call.callId)}/end`,
        { method: 'POST' },
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to end the call.')
    } finally {
      await roomRef.current?.disconnect()
      onEnd()
    }
  }
  return (
    <div className="call-interface">
      <div className="call-interface-heading">
        <span>{call.type === 'VIDEO' ? 'Video call' : 'Voice call'}</span>
        <span className={connected ? 'call-online' : 'call-connecting'}>
          {connecting ? 'Connecting...' : connected ? 'Connected' : 'Disconnected'}
        </span>
      </div>
      {error && <div className="call-error" role="alert">{error}</div>}
      {call.type === 'VIDEO' ? (
        <div className="call-video-stage">
          <div className="call-remote-video" ref={remoteVideoRef}>
            {!connected && <p>Waiting for connection...</p>}
          </div>
          <div className="call-local-video" ref={localVideoRef} />
        </div>
      ) : (
        <div className="call-voice-stage">
          <div className="call-avatar">♡</div>
          <h3>Voice call</h3>
          <p>
            {connecting ? 'Connecting your call...' : connected ? 'You are connected' : 'Call disconnected'}
          </p>
          <div ref={remoteVideoRef} />
        </div>
      )}
      <div className="call-controls">
        <button type="button" onClick={() => void toggleMicrophone()} disabled={!connected}>
          {muted ? 'Unmute' : 'Mute'}
        </button>
        {call.type === 'VIDEO' && (
          <button type="button" onClick={() => void toggleCamera()} disabled={!connected}>
            {cameraEnabled ? 'Camera off' : 'Camera on'}
          </button>
        )}
        <button type="button" className="call-end-button" onClick={() => void endCall()}>
          End call
        </button>
      </div>
    </div>
  )
}