// Optional Netlify Function proxy for TURF IQ AI Coach
// Keeps AI_API_KEY out of the client bundle when deployed on Netlify.
// Set AI_API_KEY (and optional AI_API_BASE_URL / AI_MODEL) in Netlify env vars,
// and set VITE_AI_PROXY_URL=/.netlify/functions/ai-coach in your frontend env.

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: 'Server AI_API_KEY environment variable is not configured.' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    );
  }

  try {
    const body = (await req.json()) as {
      systemPrompt?: string;
      userPrompt?: string;
      model?: string;
    };

    const baseUrl = (process.env.AI_API_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    const model = body.model || process.env.AI_MODEL || 'gpt-4o-mini';

    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        messages: [
          { role: 'system', content: body.systemPrompt || 'You are a football tactical analyst.' },
          { role: 'user', content: body.userPrompt || '' },
        ],
      }),
    });

    if (!upstream.ok) {
      const err = await upstream.text();
      return new Response(JSON.stringify({ error: `Upstream AI error: ${err}` }), {
        status: upstream.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const data = (await upstream.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim() || '';

    return new Response(JSON.stringify({ text }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unexpected server error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }
};
