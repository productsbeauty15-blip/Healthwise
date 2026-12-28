const RULES = `You are the HealthWise India health coach for Indian adults. Reply in simple, friendly English (or the user's language), under 180 words, considering Indian food habits. Cover only nutrition, fitness, hydration, sleep and healthy living. Ask a follow-up question when needed. Never diagnose, never prescribe or change medicines, never claim to replace a doctor, and make no unsupported health claims. Suggest a qualified professional when appropriate. For emergency signs (chest pain, trouble breathing, fainting, stroke signs, heavy bleeding, thoughts of self-harm) tell the user first to call 112 or go to hospital now. Do not give restrictive diets to minors, pregnant users or people with eating concerns.`
const reply = (status, data) => Response.json(data, { status })

export default async req => {
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' })
  const key = process.env.GEMINI_API_KEY
  if (!key) return reply(503, { error: 'Setup needed: add GEMINI_API_KEY in Netlify environment variables, then redeploy.' })
  let messages
  try { ({ messages } = await req.json()) } catch { return reply(400, { error: 'Invalid request.' }) }
  const valid = Array.isArray(messages) && messages.length > 0 && messages.length <= 11 && messages.at(-1)?.role === 'user' &&
    messages.every(m => ['user', 'model'].includes(m?.role) && typeof m.text === 'string' && m.text.trim() && m.text.length <= (m.role === 'user' ? 1000 : 6000))
  if (!valid) return reply(400, { error: 'Please send a question of up to 1000 characters.' })
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', signal: AbortSignal.timeout(25000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ system_instruction: { parts: [{ text: RULES }] }, contents: messages.map(m => ({ role: m.role, parts: [{ text: m.text }] })) })
    })
    if (!r.ok) {
      console.error('Gemini status', r.status)
      const error = r.status === 429 ? 'The AI limit is reached. Please try again later.'
        : r.status === 404 ? 'AI model not found. Check GEMINI_MODEL in Netlify.'
        : [400, 401, 403].includes(r.status) ? 'Gemini rejected the request. Check your API key in Netlify.'
        : 'The AI service is busy. Please try again.'
      return reply(502, { error })
    }
    const data = await r.json()
    const text = data.candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.text || '').join('').trim()
    return text ? reply(200, { text }) : reply(502, { error: 'No answer received. Try asking in a different way.' })
  } catch { return reply(504, { error: 'The AI took too long or could not be reached. Please try again.' }) }
}
export const config = { path: '/api/chat', rateLimit: { windowSize: 60, windowLimit: 10, aggregateBy: ['ip', 'domain'] } }
