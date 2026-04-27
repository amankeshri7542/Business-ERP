import useAuthStore from '../store/authStore';

const baseURL = import.meta.env.VITE_API_URL || '/api';

/**
 * Stream a chat response from the AI assistant.
 *
 * The backend writes SSE events:
 *   - "tool"  → { name, args }     (model is calling a DB tool)
 *   - "delta" → { text }           (assistant text token)
 *   - "done"  → {}                 (response complete)
 *   - "error" → { message }        (fatal error)
 *
 * Browser's native EventSource doesn't support POST, so we use fetch with
 * a manually parsed text stream.
 *
 * @param {object} args
 * @param {string} args.message            User's question
 * @param {Array}  args.history            Prior [{role, content}] messages
 * @param {AbortSignal} args.signal        Abort the request
 * @param {(text:string)=>void} args.onDelta  Called for each text token
 * @param {(name:string,args:object)=>void} args.onTool  Called when a tool fires
 * @param {()=>void} args.onDone           Called when response completes
 * @param {(message:string)=>void} args.onError  Called on error
 */
export async function streamAiChat({ message, history, signal, onDelta, onTool, onDone, onError }) {
  const token = useAuthStore.getState().accessToken;

  let response;
  try {
    response = await fetch(`${baseURL}/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        Authorization: token ? `Bearer ${token}` : '',
      },
      body: JSON.stringify({ message, history: history || [] }),
      credentials: 'include',
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') return;
    onError?.('Network error. Check your connection.');
    return;
  }

  if (!response.ok) {
    if (response.status === 401) {
      useAuthStore.getState().logout();
      window.location.href = '/login';
      return;
    }
    let errMsg = `Server error (${response.status})`;
    try {
      const data = await response.json();
      if (data?.error) errMsg = data.error;
    } catch {
      // not JSON
    }
    onError?.(errMsg);
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // SSE events are separated by blank lines (\n\n)
      let idx;
      while ((idx = buffer.indexOf('\n\n')) !== -1) {
        const rawEvent = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        parseAndDispatch(rawEvent, { onDelta, onTool, onDone, onError });
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    onError?.('Connection lost.');
  }
}

function parseAndDispatch(rawEvent, handlers) {
  let eventName = 'message';
  const dataLines = [];

  for (const line of rawEvent.split('\n')) {
    if (line.startsWith(':')) continue; // SSE comment / heartbeat
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trim());
    }
  }

  if (dataLines.length === 0) return;

  let data;
  try {
    data = JSON.parse(dataLines.join('\n'));
  } catch {
    return;
  }

  switch (eventName) {
    case 'delta':
      handlers.onDelta?.(data.text || '');
      break;
    case 'tool':
      handlers.onTool?.(data.name, data.args || {});
      break;
    case 'done':
      handlers.onDone?.();
      break;
    case 'error':
      handlers.onError?.(data.message || 'Unknown error');
      break;
    default:
      break;
  }
}
