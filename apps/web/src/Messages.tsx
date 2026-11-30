
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from './lib/AuthContext'
import { apiRequest } from './lib/api'
import CallInterface from './CallInterface'
import './Messages.css'

interface Message {
  id: string
  senderProfileId: string
  content: string
  status?: string
  createdAt: string
}

interface Conversation {
  matchId: string
  intent: string
  conversationId: string | null
  otherProfile: {
    id: string
    displayName: string
    photos: {
      id: string
      secureUrl: string
    }[]
  }
  lastMessage: Message | null
  createdAt: string
}

interface ConversationsResponse {
  conversations: Conversation[]
  count: number
}

interface MessagesResponse {
  conversationId: string
  messages: Message[]
  count: number
}

interface CreateConversationResponse {
  success: boolean
  conversation: {
    id: string
  }
}

interface SendMessageResponse {
  sent: boolean
  duplicate: boolean
  message: Message
  remainingCredits: number
}

interface JoinResponse {
  success: boolean
  error?: string
}
interface CallCredentials {
  callId: string
  type: 'VOICE' | 'VIDEO'
  status: string
  roomName: string
  serverUrl: string
  participantToken: string
}
interface IncomingCall {
  callId: string
  callerProfileId: string
  callerName: string
  type: 'VOICE' | 'VIDEO'
  createdAt: string
}
interface CallStartedResponse {
  call: {
    id: string
    type: 'VOICE' | 'VIDEO'
    status: string
    recipientProfileId: string
    roomName: string
  }
  serverUrl: string
  participantToken: string
}

function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDate(value: string): string {
  const date = new Date(value)

  if (date.toDateString() === new Date().toDateString()) {
    return 'Today'
  }

  return date.toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
  })
}

export default function Messages() {
  const { profile, socket } = useAuth()

  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeConversation, setActiveConversation] =
    useState<Conversation | null>(null)

  const [messages, setMessages] = useState<Message[]>([])
  const [messageInput, setMessageInput] = useState('')

  const [loadingConversations, setLoadingConversations] = useState(true)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [sending, setSending] = useState(false)

  const [error, setError] = useState('')
  const [credits, setCredits] = useState<number | null>(null)
  const [socketConnected, setSocketConnected] = useState(false)
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null)
  const [outgoingCall, setOutgoingCall] = useState<{ callId: string; type: 'VOICE' | 'VIDEO'; recipientName: string } | null>(null)
  const [callCredentials, setCallCredentials] = useState<CallCredentials | null>(null)
  const [callBusy, setCallBusy] = useState(false)
  const [callError, setCallError] = useState('')

  const bottomRef = useRef<HTMLDivElement>(null)
  const activeConversationRef = useRef<string | null>(null)
  const socketRef = useRef(socket)

  const myProfileId = profile?.id

  useEffect(() => {
    socketRef.current = socket
  }, [socket])

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({
      behavior: 'smooth',
    })
  }

  const loadConversations = useCallback(async () => {
    try {
      setLoadingConversations(true)
      setError('')

      const response =
        await apiRequest<ConversationsResponse>(
          '/api/messages/conversations',
        )

      setConversations(response.conversations || [])
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load conversations.',
      )
    } finally {
      setLoadingConversations(false)
    }
  }, [])

  useEffect(() => {
    void loadConversations()
  }, [loadConversations])

  const appendMessage = useCallback((message: Message) => {
    setMessages((previous) => {
      if (previous.some((item) => item.id === message.id)) {
        return previous
      }

      return [...previous, message]
    })

    setConversations((previous) =>
      previous.map((conversation) =>
        conversation.conversationId ===
        activeConversationRef.current
          ? {
              ...conversation,
              lastMessage: message,
            }
          : conversation,
      ),
    )
  }, [])

  const selectConversation = useCallback(
    async (conversation: Conversation) => {
      try {
        setError('')
        setActiveConversation(conversation)
        setMessages([])
        setLoadingMessages(true)

        let conversationId = conversation.conversationId

        // Create a conversation if this match does not have one yet.
        if (!conversationId) {
          const created =
            await apiRequest<CreateConversationResponse>(
              '/api/messages/conversations',
              {
                method: 'POST',
                body: JSON.stringify({
                  matchId: conversation.matchId,
                }),
              },
            )

          conversationId = created.conversation.id

          conversation = {
            ...conversation,
            conversationId,
          }

          setActiveConversation(conversation)

          setConversations((previous) =>
            previous.map((item) =>
              item.matchId === conversation.matchId
                ? conversation
                : item,
            ),
          )
        }

        activeConversationRef.current = conversationId

        const response =
          await apiRequest<MessagesResponse>(
            `/api/messages/${encodeURIComponent(conversationId)}`,
          )

        if (activeConversationRef.current !== conversationId) {
          return
        }

        setMessages(response.messages || [])

        const currentSocket = socketRef.current

        if (currentSocket) {
          if (currentSocket.connected) {
            currentSocket.emit(
              'conversation:join',
              conversationId,
              (result: JoinResponse) => {
                if (!result.success) {
                  setError(
                    result.error || 'Unable to join live conversation.',
                  )
                }
              },
            )
          }
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to open this conversation.',
        )
      } finally {
        setLoadingMessages(false)
      }
    },
    [],
  )

  // Keep track of Socket.IO connection state.
  useEffect(() => {
    if (!socket) {
      setSocketConnected(false)
      return
    }

    const onConnect = () => {
      setSocketConnected(true)

      const conversationId = activeConversationRef.current

      if (conversationId) {
        socket.emit(
          'conversation:join',
          conversationId,
          (result: JoinResponse) => {
            if (!result.success) {
              setError(
                result.error || 'Unable to reconnect to conversation.',
              )
            }
          },
        )
      }
    }

    const onDisconnect = () => {
      setSocketConnected(false)
    }

    const onNewMessage = (message: Message & {
      conversationId: string
    }) => {
      if (
        message.conversationId === activeConversationRef.current
      ) {
        appendMessage(message)
      }

      void loadConversations()
    }

    socket.on('connect', onConnect)
    socket.on('disconnect', onDisconnect)
    socket.on('message:new', onNewMessage)

    setSocketConnected(socket.connected)

    if (socket.connected && activeConversationRef.current) {
      socket.emit(
        'conversation:join',
        activeConversationRef.current,
        () => {},
      )
    }

    return () => {
      socket.off('connect', onConnect)
      socket.off('disconnect', onDisconnect)
      socket.off('message:new', onNewMessage)

      const conversationId = activeConversationRef.current

      if (conversationId && socket.connected) {
        socket.emit('conversation:leave', conversationId)
      }
    }
  }, [socket, appendMessage, loadConversations])

  // Listen for incoming and outgoing call events.
  useEffect(() => {
    if (!socket) return
    const onIncomingCall = (call: IncomingCall) => {
      setIncomingCall(call)
      setCallError('')
    }
    const onCallAccepted = async (event: {
      callId: string
      recipientProfileId: string
      recipientName: string
    }) => {
      if (!outgoingCall || outgoingCall.callId !== event.callId) return
      try {
        const credentials = await apiRequest<CallCredentials>(
          `/api/calls/${encodeURIComponent(event.callId)}/token`,
          { method: 'POST' },
        )
        setCallCredentials(credentials)
        setOutgoingCall(null)
      } catch (err) {
        setCallError(
          err instanceof Error ? err.message : 'Unable to join the call.',
        )
        setOutgoingCall(null)
      }
    }
    const onCallRejected = (event: { callId: string }) => {
      if (outgoingCall?.callId === event.callId) {
        setOutgoingCall(null)
        setCallError('Your call was declined.')
      }
    }
    const onCallEnded = (event: { callId: string; status?: string }) => {
      if (outgoingCall?.callId === event.callId) {
        setOutgoingCall(null)
      }
      if (incomingCall?.callId === event.callId) {
        setIncomingCall(null)
      }
      if (callCredentials?.callId === event.callId) {
        setCallCredentials(null)
      }
    }
    socket.on('call:incoming', onIncomingCall)
    socket.on('call:accepted', onCallAccepted)
    socket.on('call:rejected', onCallRejected)
    socket.on('call:ended', onCallEnded)
    return () => {
      socket.off('call:incoming', onIncomingCall)
      socket.off('call:accepted', onCallAccepted)
      socket.off('call:rejected', onCallRejected)
      socket.off('call:ended', onCallEnded)
    }
  }, [socket, outgoingCall, incomingCall, callCredentials])
  // Scroll when new messages arrive.
  useEffect(() => {
    scrollToBottom()
  }, [messages])

  async function startCall(type: 'VOICE' | 'VIDEO') {
    if (!activeConversation || callBusy || outgoingCall || callCredentials) return
    try {
      setCallBusy(true)
      setCallError('')
      const response = await apiRequest<CallStartedResponse>(
        '/api/calls',
        {
          method: 'POST',
          body: JSON.stringify({
            recipientProfileId: activeConversation.otherProfile.id,
            type,
          }),
        },
      )
      setOutgoingCall({
        callId: response.call.id,
        type,
        recipientName: activeConversation.otherProfile.displayName,
      })
    } catch (err) {
      setCallError(
        err instanceof Error ? err.message : 'Unable to start the call.',
      )
    } finally {
      setCallBusy(false)
    }
  }
  async function acceptIncomingCall() {
    if (!incomingCall || callBusy) return
    try {
      setCallBusy(true)
      setCallError('')
      const credentials = await apiRequest<CallCredentials>(
        `/api/calls/${encodeURIComponent(incomingCall.callId)}/accept`,
        { method: 'POST' },
      )
      setCallCredentials(credentials)
      setIncomingCall(null)
    } catch (err) {
      setCallError(
        err instanceof Error ? err.message : 'Unable to accept the call.',
      )
    } finally {
      setCallBusy(false)
    }
  }
  async function rejectIncomingCall() {
    if (!incomingCall || callBusy) return
    try {
      setCallBusy(true)
      await apiRequest(
        `/api/calls/${encodeURIComponent(incomingCall.callId)}/reject`,
        { method: 'POST' },
      )
      setIncomingCall(null)
    } catch (err) {
      setCallError(
        err instanceof Error ? err.message : 'Unable to reject the call.',
      )
    } finally {
      setCallBusy(false)
    }
  }
  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const content = messageInput.trim()
    const conversationId = activeConversationRef.current

    if (!content || !conversationId || sending) {
      return
    }

    if (content.length > 5000) {
      setError('Messages cannot exceed 5,000 characters.')
      return
    }

    try {
      setSending(true)
      setError('')

      const response =
        await apiRequest<SendMessageResponse>(
          `/api/messages/${encodeURIComponent(conversationId)}`,
          {
            method: 'POST',
            body: JSON.stringify({
              content,
              idempotencyKey: crypto.randomUUID(),
            }),
          },
        )

      appendMessage(response.message)
      setMessageInput('')
      setCredits(response.remainingCredits)

      void loadConversations()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to send your message.',
      )
    } finally {
      setSending(false)
    }
  }

  function openConversation(conversation: Conversation) {
    const previousId = activeConversationRef.current

    if (previousId && socketRef.current?.connected) {
      socketRef.current.emit('conversation:leave', previousId)
    }

    activeConversationRef.current = null
    void selectConversation(conversation)
  }

  if (!myProfileId) {
    return (
      <div className="messages-state">
        Your profile is not available. Please complete your profile first.
      </div>
    )
  }

  return (
    <section className="messages-section">
      <div className="messages-heading">
        <div>
          <span className="messages-eyebrow">STAY CONNECTED</span>
          <h2>Messages</h2>
          <p>Continue conversations with your connections.</p>
        </div>

        <div className="messages-connection">
          <span
            className={`connection-dot ${
              socketConnected ? 'online' : 'offline'
            }`}
          />
          {socketConnected ? 'Live connection' : 'Connecting...'}
        </div>
      </div>

      {error && (
        <div className="messages-error">
          {error}
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Dismiss error"
          >
            Ã—
          </button>
        </div>
      )}

      {callError && (
        <div className="messages-error">
          {callError}
          <button type="button" onClick={() => setCallError('')} aria-label="Dismiss call error">
            ×
          </button>
        </div>
      )}
      {incomingCall && (
        <div className="messages-error">
          <strong>
            Incoming {incomingCall.type === 'VIDEO' ? 'video' : 'voice'} call from {incomingCall.callerName}
          </strong>
          <button type="button" disabled={callBusy} onClick={() => void acceptIncomingCall()}>
            Accept
          </button>
          <button type="button" disabled={callBusy} onClick={() => void rejectIncomingCall()}>
            Reject
          </button>
        </div>
      )}
      {outgoingCall && (
        <div className="messages-error">
          Calling {outgoingCall.recipientName} — waiting for them to answer...
        </div>
      )}
      <div className="messages-layout">
        <aside className="conversation-sidebar">
          <div className="conversation-sidebar-heading">
            <h3>Conversations</h3>
            <span>{conversations.length}</span>
          </div>

          {loadingConversations ? (
            <div className="messages-state">
              Loading conversations...
            </div>
          ) : conversations.length === 0 ? (
            <div className="messages-empty">
              <div className="messages-empty-icon">â™¡</div>
              <h4>No conversations yet</h4>
              <p>
                When you match with someone, you can start chatting here.
              </p>
            </div>
          ) : (
            <div className="conversation-list">
              {conversations.map((conversation) => {
                const selected =
                  activeConversation?.matchId === conversation.matchId

                const photo =
                  conversation.otherProfile.photos?.[0]?.secureUrl

                return (
                  <button
                    type="button"
                    key={conversation.matchId}
                    className={`conversation-item ${
                      selected ? 'selected' : ''
                    }`}
                    onClick={() => openConversation(conversation)}
                  >
                    <div className="conversation-avatar">
                      {photo ? (
                        <img
                          src={photo}
                          alt={conversation.otherProfile.displayName}
                        />
                      ) : (
                        <span>
                          {conversation.otherProfile.displayName
                            .charAt(0)
                            .toUpperCase()}
                        </span>
                      )}
                    </div>

                    <div className="conversation-info">
                      <strong>
                        {conversation.otherProfile.displayName}
                      </strong>
                      <p>
                        {conversation.lastMessage?.content ||
                          'You are connected. Say hello!'}
                      </p>
                    </div>

                    {conversation.lastMessage && (
                      <time>
                        {formatDate(
                          conversation.lastMessage.createdAt,
                        )}
                      </time>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </aside>

        <main className="chat-panel">
          {callCredentials ? (
            <CallInterface
              call={callCredentials}
              onEnd={() => setCallCredentials(null)}
            />
          ) : !activeConversation ? (
            <div className="chat-welcome">
              <div className="chat-welcome-icon">â™¡</div>
              <h3>Your conversations</h3>
              <p>
                Select someone from the list to start chatting.
              </p>
            </div>
          ) : (
            <>
              <header className="chat-header">
                <div className="chat-header-person">
                  <div className="conversation-avatar">
                    {activeConversation.otherProfile.photos?.[0]
                      ?.secureUrl ? (
                      <img
                        src={
                          activeConversation.otherProfile.photos[0]
                            .secureUrl
                        }
                        alt={activeConversation.otherProfile.displayName}
                      />
                    ) : (
                      <span>
                        {activeConversation.otherProfile.displayName
                          .charAt(0)
                          .toUpperCase()}
                      </span>
                    )}
                  </div>

                  <div>
                    <strong>
                      {activeConversation.otherProfile.displayName}
                    </strong>
                    <p>
                      {socketConnected
                        ? 'Connected'
                        : 'Reconnecting...'}
                    </p>
                  </div>
                </div>

                <div className="chat-call-actions">
                  <button
                    type="button"
                    onClick={() => void startCall('VOICE')}
                    disabled={callBusy || !!outgoingCall || !!callCredentials || !!incomingCall}
                    title="Start voice call"
                  >
                    Voice call
                  </button>
                  <button
                    type="button"
                    onClick={() => void startCall('VIDEO')}
                    disabled={callBusy || !!outgoingCall || !!callCredentials || !!incomingCall}
                    title="Start video call"
                  >
                    Video call
                  </button>
                </div>
                <div className="chat-credit">
                  {credits !== null
                    ? `${credits} credits remaining`
                    : 'Messages use 1 credit'}
                </div>
              </header>

              <div className="chat-messages">
                {loadingMessages ? (
                  <div className="messages-state">
                    Loading messages...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="chat-first-message">
                    <span>â™¡</span>
                    <h4>Start a conversation</h4>
                    <p>
                      Send a friendly message to{' '}
                      {activeConversation.otherProfile.displayName}.
                    </p>
                  </div>
                ) : (
                  messages.map((message) => {
                    const mine =
                      message.senderProfileId === myProfileId

                    return (
                      <div
                        key={message.id}
                        className={`message-row ${
                          mine ? 'mine' : 'theirs'
                        }`}
                      >
                        <div className="message-bubble">
                          <p>{message.content}</p>
                          <time>{formatTime(message.createdAt)}</time>
                        </div>
                      </div>
                    )
                  })
                )}

                <div ref={bottomRef} />
              </div>

              <form
                className="chat-composer"
                onSubmit={sendMessage}
              >
                <textarea
                  value={messageInput}
                  onChange={(event) =>
                    setMessageInput(event.target.value)
                  }
                  placeholder="Write a message..."
                  maxLength={5000}
                  rows={1}
                  disabled={sending || loadingMessages}
                />

                <button
                  type="submit"
                  disabled={
                    sending ||
                    !messageInput.trim() ||
                    loadingMessages
                  }
                >
                  {sending ? 'Sending...' : 'Send'}
                  <span>âž¤</span>
                </button>
              </form>

              <div className="chat-composer-note">
                Each sent message uses 1 credit.
              </div>
            </>
          )}
        </main>
      </div>
    </section>
  )
}






