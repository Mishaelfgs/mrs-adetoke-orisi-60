import { messageSchema } from './_lib/contract.js'
import { db, handle, HttpError, json, rateLimit, readBody } from './_lib/server.js'

export const POST = handle(async (request) => {
  const input = await readBody(request, messageSchema)
  if (input.website) return json({ ok: true })
  if ((input.message.match(/https?:\/\/|www\./gi) ?? []).length > 1) {
    throw new HttpError(400, 'Please remove the links from your message.')
  }
  await rateLimit(request, 'message', 40, 2000)
  const { error } = await db().from('birthday_messages').insert({
    contributor_name: input.name,
    relationship: input.relationship,
    message: input.message,
  })
  if (error) throw error
  return json({ ok: true }, 201)
})
