// Vercel serverless endpoint for Breaking the Self AI reflection.
// Configure OPENROUTER_API_KEY as a sensitive project environment variable in Vercel.
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  if (!process.env.OPENROUTER_API_KEY) {
    return res.status(503).json({ error: 'AI is not configured yet. The site owner needs to add OPENROUTER_API_KEY in Vercel project settings.' });
  }
  const body = req.body || {};
  const thought = typeof body.thought === 'string' ? body.thought.trim() : '';
  const context = typeof body.context === 'string' ? body.context.trim() : '';
  const modes = new Set(['thought', 'assumptions', 'patterns', 'letters', 'next']);
  const mode = modes.has(body.mode) ? body.mode : 'thought';
  if (!thought) return res.status(400).json({ error: 'Please provide a thought to explore.' });
  if (thought.length > 3000 || context.length > 2000) {
    return res.status(413).json({ error: 'Please keep the thought under 3,000 characters and extra context under 2,000.' });
  }
  const modeGuide = {
    thought: 'Unpack the thought: identify its central claim, separate observation from interpretation, and offer two alternative ways to view it.',
    assumptions: 'Gently identify assumptions beneath the thought. Ask which are supported, which are uncertain, and what evidence could change the view.',
    patterns: 'Explore possible recurring patterns without claiming to diagnose or infer a personality. Distinguish what the user said from any tentative interpretation.',
    letters: 'Treat letter meanings as the user’s own creative symbols, not as a scientific decoding system. Reflect on the sentence they form and compare it with the original thought.',
    next: 'Help the user choose one small, realistic action or question they can try next. Avoid grand promises.'
  };
  const instructions = [
    'You are the Breaking the Self Reflection Guide, an AI companion for a philosophical self-inquiry project by author Naeem Zulfiqar Ali.',
    'Guide the user through curiosity, clarity, and agency. Do not tell them who they are or claim to reveal a hidden truth.',
    'Be warm, thoughtful, precise, non-judgmental, and concise. Use clear headings and a few short paragraphs.',
    'Treat the project’s letter exercise as personal metaphor, never as established psychology or a validated assessment.',
    'Do not diagnose, provide therapy, or present yourself as a mental-health professional. If the user appears in immediate danger or may harm themselves or someone else, respond with supportive urgent-safety guidance and encourage contacting local emergency services or a trusted person.',
    'Do not reinforce delusions, paranoia, or harmful certainty. Acknowledge feelings while gently grounding interpretations.',
    'Do not make up facts, memories, or psychological explanations. Do not claim the website stores or remembers the user’s reflections.',
    'For this request: ' + modeGuide[mode],
    'End with one useful question the user can consider. Keep the response under 350 words.'
  ].join(' ');
  const userMessage = 'Thought to explore:\n' + thought + (context ? '\n\nPersonal letter meanings or extra context:\n' + context : '');
  try {
    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + process.env.OPENROUTER_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openrouter/free',
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: userMessage }
        ],
        max_tokens: 650,
        temperature: 0.7
      })
    });
    const result = await upstream.json();
    if (!upstream.ok) {
      const apiCode = result && result.error && (result.error.code || result.error.type);
      console.error('OpenRouter response error:', upstream.status, apiCode);
      if (upstream.status === 429) {
        return res.status(503).json({ error: 'The AI service is temporarily at its usage limit. Please check your OpenRouter account or try again later.' });
      }
      if (upstream.status === 401) {
        return res.status(503).json({ error: 'The OpenRouter API key could not be authenticated. Please check OPENROUTER_API_KEY in Vercel.' });
      }
      return res.status(502).json({ error: 'The AI service could not complete this reflection. Please try again shortly.' });
    }
    const message = result && result.choices && result.choices[0] && result.choices[0].message;
    const content = message && message.content;
    let reflection = '';
    if (typeof content === 'string') {
      reflection = content.trim();
    } else if (Array.isArray(content)) {
      reflection = content.map(part => {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        if (part && typeof part.content === 'string') return part.content;
        return '';
      }).filter(Boolean).join('\n').trim();
    }
    if (!reflection) {
      console.error('OpenRouter returned no displayable content:', JSON.stringify({
        finish_reason: result && result.choices && result.choices[0] && result.choices[0].finish_reason,
        message_keys: message ? Object.keys(message) : [],
        content_type: Array.isArray(content) ? 'array' : typeof content,
        has_reasoning: !!(message && message.reasoning)
      }));
      return res.status(502).json({ error: 'The AI provider returned no readable answer. Please try again; if it repeats, the selected free model may be unavailable.' });
    }
    return res.status(200).json({ reflection });
  } catch (error) {
    console.error('Reflection endpoint error:', error && error.message);
    return res.status(502).json({ error: 'The AI service is temporarily unavailable. Please try again.' });
  }
};
