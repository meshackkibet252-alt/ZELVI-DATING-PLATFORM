import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { AccessToken } from 'livekit-server-sdk'
import { prisma } from './database.js'
import { getSocketServer } from './socket.js'
type CallTypeInput = 'VOICE' | 'VIDEO'
async function getActiveProfile(request: any) {
  await request.jwtVerify()
  const userId = request.user?.sub ?? request.user?.id
  if (!userId) return null
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  })
  if (!user || user.status !== 'ACTIVE' || !user.emailVerifiedAt || !user.profile) {
    return null
  }
  return { userId: user.id, profile: user.profile }
}
async function getAuthorizedCall(profileId: string, callId: string) {
  const call = await prisma.callSession.findUnique({
    where: { id: callId },
    include: {
      caller: { include: { user: true } },
      recipient: { include: { user: true } },
    },
  })
  if (!call || (
    call.callerProfileId !== profileId &&
    call.recipientProfileId !== profileId
  )) return null
  return call
}
async function callStillAllowed(callerProfileId: string, recipientProfileId: string) {
  const [match, block] = await Promise.all([
    prisma.match.findFirst({
      where: {
        OR: [
          { profileAId: callerProfileId, profileBId: recipientProfileId },
          { profileAId: recipientProfileId, profileBId: callerProfileId },
        ],
      },
    }),
    prisma.profileBlock.findFirst({
      where: {
        OR: [
          { blockerProfileId: callerProfileId, blockedProfileId: recipientProfileId },
          { blockerProfileId: recipientProfileId, blockedProfileId: callerProfileId },
        ],
      },
    }),
  ])
  return Boolean(match) && !block
}
async function createParticipantToken(
  roomName: string,
  profileId: string,
  displayName: string,
) {
  const livekitUrl = process.env.LIVEKIT_URL
  const apiKey = process.env.LIVEKIT_API_KEY
  const apiSecret = process.env.LIVEKIT_API_SECRET
  if (!livekitUrl || !apiKey || !apiSecret) {
    throw new Error('LiveKit environment variables are not configured')
  }
  const token = new AccessToken(apiKey, apiSecret, {
    identity: profileId,
    name: displayName,
    ttl: '10m',
  })
  token.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
  })
  return {
    serverUrl: livekitUrl,
    participantToken: await token.toJwt(),
  }
}
function emitToUser(userId: string, event: string, payload: unknown) {
  getSocketServer()?.to(`user:${userId}`).emit(event, payload)
}
export async function registerCallRoutes(app: FastifyInstance) {
  // Start a call.
  app.post<{
    Body: {
      recipientProfileId?: string
      type?: CallTypeInput
    }
  }>('/api/calls', async (request, reply) => {
    const auth = await getActiveProfile(request)
    if (!auth) {
      return reply.code(401).send({ error: 'Active verified account required' })
    }
    const recipientProfileId = request.body?.recipientProfileId
    const type = request.body?.type
    if (
      typeof recipientProfileId !== 'string' ||
      recipientProfileId.length < 1 ||
      recipientProfileId.length > 128 ||
      (type !== 'VOICE' && type !== 'VIDEO')
    ) {
      return reply.code(400).send({
        error: 'A valid recipientProfileId and call type are required',
      })
    }
    if (recipientProfileId === auth.profile.id) {
      return reply.code(400).send({ error: 'You cannot call yourself' })
    }
    const recipient = await prisma.profile.findUnique({
      where: { id: recipientProfileId },
      include: { user: true },
    })
    if (
      !recipient ||
      recipient.user.status !== 'ACTIVE' ||
      !recipient.user.emailVerifiedAt
    ) {
      return reply.code(404).send({ error: 'Recipient not available' })
    }
    if (!(await callStillAllowed(auth.profile.id, recipient.id))) {
      return reply.code(403).send({
        error: 'Calls are available only between unblocked mutual matches',
      })
    }
    const existingCall = await prisma.callSession.findFirst({
      where: {
        status: { in: ['RINGING', 'ACCEPTED'] },
        OR: [
          {
            callerProfileId: auth.profile.id,
            recipientProfileId: recipient.id,
          },
          {
            callerProfileId: recipient.id,
            recipientProfileId: auth.profile.id,
          },
        ],
      },
    })
    if (existingCall) {
      return reply.code(409).send({
        error: 'A call is already active between these profiles',
      })
    }
    const roomName = `zelvi-call-${randomUUID()}`
    const call = await prisma.callSession.create({
      data: {
        callerProfileId: auth.profile.id,
        recipientProfileId: recipient.id,
        roomName,
        type,
      },
    })
    try {
      const callerToken = await createParticipantToken(
        roomName,
        auth.profile.id,
        auth.profile.displayName,
      )
      emitToUser(recipient.userId, 'call:incoming', {
        callId: call.id,
        callerProfileId: auth.profile.id,
        callerName: auth.profile.displayName,
        type: call.type,
        createdAt: call.createdAt,
      })
      return reply.code(201).send({
        call: {
          id: call.id,
          type: call.type,
          status: call.status,
          recipientProfileId: recipient.id,
          roomName: call.roomName,
        },
        ...callerToken,
      })
    } catch (error) {
      await prisma.callSession.update({
        where: { id: call.id },
        data: { status: 'ENDED', endedAt: new Date() },
      })
      request.log.error(error)
      return reply.code(503).send({ error: 'Unable to start call service' })
    }
  })
  // Accept an incoming call.
  app.post<{ Params: { callId: string } }>(
    '/api/calls/:callId/accept',
    async (request, reply) => {
      const auth = await getActiveProfile(request)
      if (!auth) {
        return reply.code(401).send({ error: 'Active verified account required' })
      }
      const call = await getAuthorizedCall(auth.profile.id, request.params.callId)
      if (!call || call.recipientProfileId !== auth.profile.id) {
        return reply.code(404).send({ error: 'Incoming call not found' })
      }
      if (call.status !== 'RINGING') {
        return reply.code(409).send({ error: 'This call is no longer ringing' })
      }
      if (!(await callStillAllowed(call.callerProfileId, call.recipientProfileId))) {
        await prisma.callSession.update({
          where: { id: call.id },
          data: { status: 'ENDED', endedAt: new Date() },
        })
        return reply.code(403).send({ error: 'This call is no longer allowed' })
      }
      const updated = await prisma.callSession.updateMany({
        where: { id: call.id, status: 'RINGING' },
        data: { status: 'ACCEPTED', startedAt: new Date() },
      })
      if (updated.count !== 1) {
        return reply.code(409).send({ error: 'This call has already been answered' })
      }
      try {
        const token = await createParticipantToken(
          call.roomName,
          auth.profile.id,
          auth.profile.displayName,
        )
        emitToUser(call.caller.userId, 'call:accepted', {
          callId: call.id,
          recipientProfileId: auth.profile.id,
          recipientName: auth.profile.displayName,
        })
        return reply.send({
          callId: call.id,
          type: call.type,
          status: 'ACCEPTED',
          roomName: call.roomName,
          ...token,
        })
      } catch (error) {
        await prisma.callSession.update({
          where: { id: call.id },
          data: { status: 'ENDED', endedAt: new Date() },
        })
        request.log.error(error)
        emitToUser(call.caller.userId, 'call:ended', { callId: call.id })
        return reply.code(503).send({
          error: 'Unable to create call access token',
        })
      }
    },
  )
  // Get a participant's token after a call has been accepted.
  app.post<{ Params: { callId: string } }>(
    '/api/calls/:callId/token',
    async (request, reply) => {
      const auth = await getActiveProfile(request)
      if (!auth) {
        return reply.code(401).send({
          error: 'Active verified account required',
        })
      }
      const call = await getAuthorizedCall(
        auth.profile.id,
        request.params.callId,
      )
      if (!call) {
        return reply.code(404).send({ error: 'Call not found' })
      }
      if (call.status !== 'ACCEPTED') {
        return reply.code(409).send({
          error: 'The call must be accepted before joining',
        })
      }
      if (!(await callStillAllowed(
        call.callerProfileId,
        call.recipientProfileId,
      ))) {
        await prisma.callSession.updateMany({
          where: { id: call.id, status: 'ACCEPTED' },
          data: { status: 'ENDED', endedAt: new Date() },
        })
        emitToUser(call.caller.userId, 'call:ended', {
          callId: call.id,
          status: 'ENDED',
        })
        emitToUser(call.recipient.userId, 'call:ended', {
          callId: call.id,
          status: 'ENDED',
        })
        return reply.code(403).send({
          error: 'This call is no longer allowed',
        })
      }
      try {
        const token = await createParticipantToken(
          call.roomName,
          auth.profile.id,
          auth.profile.displayName,
        )
        return reply.send({
          callId: call.id,
          type: call.type,
          status: call.status,
          roomName: call.roomName,
          ...token,
        })
      } catch (error) {
        request.log.error(error)
        return reply.code(503).send({
          error: 'Unable to create call access token',
        })
      }
    },
  )
  // Reject an incoming call.
  app.post<{ Params: { callId: string } }>(
    '/api/calls/:callId/reject',
    async (request, reply) => {
      const auth = await getActiveProfile(request)
      if (!auth) {
        return reply.code(401).send({ error: 'Active verified account required' })
      }
      const call = await getAuthorizedCall(auth.profile.id, request.params.callId)
      if (!call || call.recipientProfileId !== auth.profile.id) {
        return reply.code(404).send({ error: 'Incoming call not found' })
      }
      const updated = await prisma.callSession.updateMany({
        where: { id: call.id, status: 'RINGING' },
        data: { status: 'REJECTED', endedAt: new Date() },
      })
      if (updated.count !== 1) {
        return reply.code(409).send({ error: 'This call is no longer ringing' })
      }
      emitToUser(call.caller.userId, 'call:rejected', { callId: call.id })
      return reply.send({ success: true, status: 'REJECTED' })
    },
  )
  // Retrieve the current user's active call.
  app.get('/api/calls/active', async (request, reply) => {
    const auth = await getActiveProfile(request)
    if (!auth) {
      return reply.code(401).send({
        error: 'Active verified account required',
      })
    }
    const call = await prisma.callSession.findFirst({
      where: {
        status: { in: ['RINGING', 'ACCEPTED'] },
        OR: [
          { callerProfileId: auth.profile.id },
          { recipientProfileId: auth.profile.id },
        ],
      },
      include: {
        caller: true,
        recipient: true,
      },
      orderBy: { createdAt: 'desc' },
    })
    if (!call) {
      return reply.send({ call: null })
    }
    const isCaller = call.callerProfileId === auth.profile.id
    const otherProfile = isCaller ? call.recipient : call.caller
    return reply.send({
      call: {
        id: call.id,
        type: call.type,
        status: call.status,
        roomName: call.roomName,
        createdAt: call.createdAt,
        startedAt: call.startedAt,
        direction: isCaller ? 'OUTGOING' : 'INCOMING',
        otherParticipant: {
          profileId: otherProfile.id,
          displayName: otherProfile.displayName,
        },
      },
    })
  })
  // Retrieve recent call history.
  app.get('/api/calls/history', async (request, reply) => {
    const auth = await getActiveProfile(request)
    if (!auth) {
      return reply.code(401).send({
        error: 'Active verified account required',
      })
    }
    const calls = await prisma.callSession.findMany({
      where: {
        OR: [
          { callerProfileId: auth.profile.id },
          { recipientProfileId: auth.profile.id },
        ],
      },
      include: {
        caller: true,
        recipient: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    return reply.send({
      calls: calls.map((call) => {
        const isCaller = call.callerProfileId === auth.profile.id
        const otherProfile = isCaller ? call.recipient : call.caller
        return {
          id: call.id,
          type: call.type,
          status: call.status,
          direction: isCaller ? 'OUTGOING' : 'INCOMING',
          createdAt: call.createdAt,
          startedAt: call.startedAt,
          endedAt: call.endedAt,
          otherParticipant: {
            profileId: otherProfile.id,
            displayName: otherProfile.displayName,
          },
        }
      }),
    })
  })  // End a call or mark an unanswered call as missed.
  app.post<{ Params: { callId: string } }>(
    '/api/calls/:callId/end',
    async (request, reply) => {
      const auth = await getActiveProfile(request)
      if (!auth) {
        return reply.code(401).send({ error: 'Active verified account required' })
      }
      const call = await getAuthorizedCall(auth.profile.id, request.params.callId)
      if (!call) {
        return reply.code(404).send({ error: 'Call not found' })
      }
      if (call.status !== 'RINGING' && call.status !== 'ACCEPTED') {
        return reply.code(409).send({ error: 'This call has already ended' })
      }
      const nextStatus = call.status === 'RINGING' ? 'MISSED' : 'ENDED'
      const updated = await prisma.callSession.updateMany({
        where: { id: call.id, status: call.status },
        data: { status: nextStatus, endedAt: new Date() },
      })
      if (updated.count !== 1) {
        return reply.code(409).send({
          error: 'Call status changed; refresh and try again',
        })
      }
      const otherUserId =
        call.callerProfileId === auth.profile.id
          ? call.recipient.userId
          : call.caller.userId
      emitToUser(otherUserId, 'call:ended', {
        callId: call.id,
        status: nextStatus,
      })
      return reply.send({ success: true, status: nextStatus })
    },
  )
}
