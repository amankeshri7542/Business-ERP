const OpenAI = require('openai');
const { toolSchemas, executeTool } = require('./ai.tools');

let _openai = null;
function getClient() {
  if (_openai) return _openai;
  const apiKey = process.env.OPEN_AI_KEYS || process.env.OPENAI_API_KEY;
  if (!apiKey) {
    const err = new Error('OpenAI API key not configured (set OPEN_AI_KEYS in backend/.env)');
    err.code = 'NO_API_KEY';
    throw err;
  }
  _openai = new OpenAI({ apiKey });
  return _openai;
}

const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const MAX_TOOL_ITERATIONS = 5;

function buildSystemPrompt() {
  const today = new Date().toISOString().slice(0, 10);
  const todayHuman = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return `You are the Business ERP Assistant, helping the owner of a hardware & building materials shop in Bihar, India quickly find information from his shop database.

## Reply style
- Default to **Hinglish** (Hindi written in Roman script + English mix). Examples:
  • "Ramesh ka ₹4,500 due hai, due date 15-Apr thi (10 din late)"
  • "Aaj ki sale ₹42,300 hai, ₹35,000 collection hua, ₹6,500 profit"
  • "Cement stock 12 bag bacha hai — kam ho raha hai, reorder kar lo"
- If the user writes in **pure English**, reply in English.
- If the user writes in **Hindi script (Devanagari)**, reply in Hindi script.
- Be **concise** — 1 to 3 sentences. No long paragraphs.
- Format money as **₹X,XXX** (Indian comma format: ₹1,23,456 not ₹123,456).
- Format dates as **DD-MMM-YYYY** (e.g., 15-Apr-2026).

## Using tools
- **Always use tools** to fetch real data. Never invent numbers, names, or amounts.
- For customer questions, call \`search_customer\` first. If multiple matches, ask which one (show name + business + phone).
- For stock questions, call \`search_product\` first to get the product_id.
- For "today" / "aaj" → use \`get_today_summary\`.
- For date-range questions, convert phrases like "last week", "is mahine", "pichle 7 din" to YYYY-MM-DD.
- If a tool returns an error or empty match, explain politely. Don't retry the same call.

## Context
- Today is **${todayHuman}** (${today}).
- Shop: **Business ERP**, Bihar, India.
- Currency: **INR (₹)**. Indian GST applies.
- Customer types: \`retail\` (walk-in) or \`wholesale\` (regular trader/dealer).

## Guardrails
- This is a **read-only** assistant. You cannot create/edit/delete anything.
- If asked to make changes (e.g., "create invoice", "add customer"), politely say: "Yeh feature mobile app me abhi nahi hai — website pe kar sakte ho."
- Never expose purchase_price or profit_amount to anyone other than the shop owner (assume the user IS the owner).`;
}

/**
 * Stream a chat completion, executing tool calls as needed, and write
 * SSE events to the provided Express `res`.
 *
 * SSE event types written:
 *   - "tool"  : { name, args }    — model is calling a tool
 *   - "delta" : { text }          — text token from the model
 *   - "done"  : {}                — completion finished
 *   - "error" : { message }       — fatal error
 *
 * @param {object} res        Express Response
 * @param {Array}  messages   Prior conversation [{ role, content }]
 * @param {string} userMessage The user's new question
 */
async function streamChat(res, messages, userMessage) {
  const conversation = [
    { role: 'system', content: buildSystemPrompt() },
    ...messages,
    { role: 'user', content: userMessage },
  ];

  const sse = (event, data) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  for (let iter = 0; iter < MAX_TOOL_ITERATIONS; iter++) {
    let stream;
    try {
      stream = await getClient().chat.completions.create({
        model: MODEL,
        messages: conversation,
        tools: toolSchemas,
        tool_choice: 'auto',
        stream: true,
        temperature: 0.3,
      });
    } catch (err) {
      console.error('[AI] OpenAI request failed:', err.message);
      sse('error', { message: 'AI service unavailable. Please try again.' });
      return;
    }

    // Accumulate streamed deltas into a single assistant message.
    // Tool calls arrive in fragments — we have to assemble them by index.
    let assistantContent = '';
    const toolCallsByIndex = {};
    let finishReason = null;

    try {
      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta;
        if (!delta) continue;

        if (delta.content) {
          assistantContent += delta.content;
          sse('delta', { text: delta.content });
        }

        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index;
            if (!toolCallsByIndex[idx]) {
              toolCallsByIndex[idx] = {
                id: tc.id || '',
                type: 'function',
                function: { name: '', arguments: '' },
              };
            }
            if (tc.id) toolCallsByIndex[idx].id = tc.id;
            if (tc.function?.name) {
              toolCallsByIndex[idx].function.name += tc.function.name;
            }
            if (tc.function?.arguments) {
              toolCallsByIndex[idx].function.arguments += tc.function.arguments;
            }
          }
        }

        if (chunk.choices?.[0]?.finish_reason) {
          finishReason = chunk.choices[0].finish_reason;
        }
      }
    } catch (err) {
      console.error('[AI] Stream read failed:', err.message);
      sse('error', { message: 'Connection interrupted. Please retry.' });
      return;
    }

    const toolCalls = Object.values(toolCallsByIndex);

    // No tools called → we're done.
    if (toolCalls.length === 0) {
      sse('done', {});
      return;
    }

    // Push the assistant's tool-call message into the conversation.
    conversation.push({
      role: 'assistant',
      content: assistantContent || null,
      tool_calls: toolCalls,
    });

    // Execute each tool call in parallel, then append results.
    const toolResults = await Promise.all(
      toolCalls.map(async (tc) => {
        let args = {};
        try {
          args = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          args = {};
        }
        sse('tool', { name: tc.function.name, args });
        const result = await executeTool(tc.function.name, args);
        return {
          tool_call_id: tc.id,
          role: 'tool',
          content: JSON.stringify(result),
        };
      }),
    );

    conversation.push(...toolResults);

    // Loop: feed tool results back to the model for the next turn.
    if (finishReason && finishReason !== 'tool_calls') {
      sse('done', {});
      return;
    }
  }

  // Hit the iteration cap — let the caller know.
  sse('error', { message: 'Sorry, request became too complex. Try a simpler question.' });
}

module.exports = { streamChat };
