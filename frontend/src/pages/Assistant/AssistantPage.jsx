import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Input,
  Button,
  Typography,
  Avatar,
  Tag,
  Space,
  Tooltip,
  Empty,
} from 'antd';
import {
  SendOutlined,
  RobotOutlined,
  UserOutlined,
  StopOutlined,
  ClearOutlined,
  ToolOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { streamAiChat } from '../../api/ai.api';

const { Text, Title } = Typography;
const { TextArea } = Input;

const SUGGESTED_PROMPTS = [
  'Aaj ki sale kitni hui?',
  'Kaun customer overdue hai?',
  'Top 5 customers by dues',
  'Cement ka stock kitna hai?',
  'Low stock items dikhao',
  "Pichle 7 din ka payment summary",
];

const TOOL_LABELS = {
  search_customer: 'Searching customers',
  get_customer_dues: 'Fetching dues',
  get_customer_ledger: 'Loading ledger',
  list_overdue_invoices: 'Loading overdue invoices',
  get_today_summary: "Fetching today's summary",
  get_sales_summary: 'Calculating sales',
  search_product: 'Searching products',
  get_product_stock: 'Checking stock',
  list_low_stock: 'Loading low-stock items',
  get_invoice_details: 'Loading invoice',
  get_top_customers: 'Ranking customers',
  get_payment_summary: 'Summarising payments',
};

// Render simple markdown-ish formatting:
//  - **bold**
//  - line breaks
function renderText(text) {
  if (!text) return null;
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return part.split('\n').map((line, j, arr) => (
      <span key={`${i}-${j}`}>
        {line}
        {j < arr.length - 1 && <br />}
      </span>
    ));
  });
}

export default function AssistantPage() {
  const [messages, setMessages] = useState([]); // { role, content, tools? }
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef(null);
  const scrollRef = useRef(null);

  // Auto-scroll to bottom on new content
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streaming]);

  const send = useCallback(
    async (text) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;

      // Build conversation history (only user + assistant text, no tools)
      const history = messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({ role: m.role, content: m.content }));

      setMessages((prev) => [
        ...prev,
        { role: 'user', content: trimmed },
        { role: 'assistant', content: '', tools: [], pending: true },
      ]);
      setInput('');
      setStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      await streamAiChat({
        message: trimmed,
        history,
        signal: controller.signal,
        onDelta: (chunk) => {
          setMessages((prev) => {
            const next = [...prev];
            const last = next[next.length - 1];
            if (last && last.role === 'assistant') {
              next[next.length - 1] = { ...last, content: last.content + chunk };
            }
            return next;
          });
        },
        onTool: (name, args) => {
          setMessages((prev) => {
            const next = [...prev];
            const last = next[next.length - 1];
            if (last && last.role === 'assistant') {
              next[next.length - 1] = {
                ...last,
                tools: [...(last.tools || []), { name, args }],
              };
            }
            return next;
          });
        },
        onDone: () => {
          setMessages((prev) => {
            const next = [...prev];
            const last = next[next.length - 1];
            if (last && last.role === 'assistant') {
              next[next.length - 1] = { ...last, pending: false };
            }
            return next;
          });
          setStreaming(false);
          abortRef.current = null;
        },
        onError: (msg) => {
          setMessages((prev) => {
            const next = [...prev];
            const last = next[next.length - 1];
            if (last && last.role === 'assistant') {
              next[next.length - 1] = {
                ...last,
                content: last.content || `⚠️ ${msg}`,
                error: msg,
                pending: false,
              };
            }
            return next;
          });
          setStreaming(false);
          abortRef.current = null;
        },
      });
    },
    [messages, streaming],
  );

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setMessages((prev) => {
      const next = [...prev];
      const last = next[next.length - 1];
      if (last && last.role === 'assistant' && last.pending) {
        next[next.length - 1] = {
          ...last,
          content: last.content || '(stopped)',
          pending: false,
        };
      }
      return next;
    });
  };

  const clearChat = () => {
    if (streaming) abortRef.current?.abort();
    setStreaming(false);
    setMessages([]);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: 'calc(100vh - 140px)',
        maxWidth: 760,
        margin: '0 auto',
      }}
    >
      <style>{`
        @keyframes uma-blink {
          0%, 50% { opacity: 1; }
          51%, 100% { opacity: 0; }
        }
        @keyframes uma-bounce {
          0%, 80%, 100% { transform: scale(0.6); opacity: 0.5; }
          40% { transform: scale(1); opacity: 1; }
        }
      `}</style>

      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingBottom: 12,
          borderBottom: '1px solid #f0f0f0',
          marginBottom: 12,
        }}
      >
        <Space>
          <Avatar
            size={40}
            icon={<RobotOutlined />}
            style={{ background: 'linear-gradient(135deg, #1677ff 0%, #722ed1 100%)' }}
          />
          <div>
            <Title level={5} style={{ margin: 0 }}>
              Business ERP Assistant
            </Title>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Apke shop ka AI assistant — Hinglish me poochhiye
            </Text>
          </div>
        </Space>
        {messages.length > 0 && (
          <Tooltip title="Clear chat">
            <Button
              type="text"
              icon={<ClearOutlined />}
              onClick={clearChat}
              disabled={streaming}
            />
          </Tooltip>
        )}
      </div>

      {/* Message list */}
      <div
        ref={scrollRef}
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '8px 4px 16px',
        }}
      >
        {messages.length === 0 ? (
          <EmptyState onPick={(p) => send(p)} />
        ) : (
          messages.map((msg, idx) => (
            <MessageBubble key={idx} msg={msg} streaming={streaming && idx === messages.length - 1} />
          ))
        )}
      </div>

      {/* Composer */}
      <div
        style={{
          borderTop: '1px solid #f0f0f0',
          paddingTop: 12,
          display: 'flex',
          gap: 8,
          alignItems: 'flex-end',
        }}
      >
        <TextArea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type your question…  e.g. 'Ramesh ka kitna due hai?'"
          autoSize={{ minRows: 1, maxRows: 4 }}
          disabled={streaming}
          style={{ flex: 1, borderRadius: 12, padding: '10px 14px' }}
        />
        {streaming ? (
          <Button
            danger
            icon={<StopOutlined />}
            onClick={stop}
            shape="circle"
            size="large"
          />
        ) : (
          <Button
            type="primary"
            icon={<SendOutlined />}
            onClick={() => send(input)}
            disabled={!input.trim()}
            shape="circle"
            size="large"
          />
        )}
      </div>
    </div>
  );
}

function EmptyState({ onPick }) {
  return (
    <div style={{ textAlign: 'center', padding: '32px 16px' }}>
      <Avatar
        size={72}
        icon={<RobotOutlined />}
        style={{
          background: 'linear-gradient(135deg, #1677ff 0%, #722ed1 100%)',
          marginBottom: 16,
        }}
      />
      <Title level={4} style={{ margin: '0 0 8px' }}>
        Namaste! 👋
      </Title>
      <Text type="secondary" style={{ display: 'block', marginBottom: 24 }}>
        Apne shop ke baare me kuch bhi poochho. Customer dues, stock, sales — sab.
      </Text>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 8,
          maxWidth: 600,
          margin: '0 auto',
        }}
      >
        {SUGGESTED_PROMPTS.map((p) => (
          <div
            key={p}
            onClick={() => onPick(p)}
            style={{
              background: '#fafafa',
              border: '1px solid #f0f0f0',
              borderRadius: 10,
              padding: '10px 14px',
              cursor: 'pointer',
              fontSize: 13,
              color: '#262626',
              textAlign: 'left',
              transition: 'all 0.15s',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = '#e6f4ff';
              e.currentTarget.style.borderColor = '#91caff';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = '#fafafa';
              e.currentTarget.style.borderColor = '#f0f0f0';
            }}
          >
            {p}
          </div>
        ))}
      </div>
    </div>
  );
}

function MessageBubble({ msg, streaming }) {
  const isUser = msg.role === 'user';
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: isUser ? 'flex-end' : 'flex-start',
        marginBottom: 12,
        gap: 8,
      }}
    >
      {!isUser && (
        <Avatar
          size={32}
          icon={<RobotOutlined />}
          style={{
            background: 'linear-gradient(135deg, #1677ff 0%, #722ed1 100%)',
            flexShrink: 0,
          }}
        />
      )}
      <div style={{ maxWidth: '78%' }}>
        {/* Tool-call pills (only on assistant messages) */}
        {!isUser && msg.tools && msg.tools.length > 0 && (
          <div style={{ marginBottom: 6, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {msg.tools.map((t, i) => (
              <Tag
                key={i}
                icon={<ToolOutlined />}
                color="blue"
                style={{ borderRadius: 12, fontSize: 11, padding: '0 8px' }}
              >
                {TOOL_LABELS[t.name] || t.name}
              </Tag>
            ))}
          </div>
        )}

        <div
          style={{
            background: isUser ? '#1677ff' : '#f5f5f5',
            color: isUser ? '#fff' : '#262626',
            padding: '10px 14px',
            borderRadius: 14,
            borderTopRightRadius: isUser ? 4 : 14,
            borderTopLeftRadius: isUser ? 14 : 4,
            fontSize: 14,
            lineHeight: 1.55,
            wordBreak: 'break-word',
            whiteSpace: 'pre-wrap',
          }}
        >
          {msg.content ? (
            <>
              {renderText(msg.content)}
              {streaming && msg.pending && <BlinkingCursor />}
            </>
          ) : streaming && msg.pending ? (
            <TypingDots />
          ) : (
            <Text type="secondary" style={{ fontStyle: 'italic' }}>
              (no response)
            </Text>
          )}
        </div>
      </div>
      {isUser && (
        <Avatar
          size={32}
          icon={<UserOutlined />}
          style={{ background: '#52c41a', flexShrink: 0 }}
        />
      )}
    </div>
  );
}

function BlinkingCursor() {
  return (
    <span
      style={{
        display: 'inline-block',
        width: 6,
        height: 14,
        background: '#1677ff',
        marginLeft: 2,
        verticalAlign: 'middle',
        animation: 'uma-blink 1s step-end infinite',
      }}
    />
  );
}

function TypingDots() {
  return (
    <span style={{ display: 'inline-flex', gap: 4, padding: '4px 0' }}>
      <Dot delay={0} />
      <Dot delay={0.2} />
      <Dot delay={0.4} />
    </span>
  );
}

function Dot({ delay }) {
  return (
    <span
      style={{
        width: 6,
        height: 6,
        borderRadius: '50%',
        background: '#bfbfbf',
        animation: `uma-bounce 1.2s infinite ease-in-out`,
        animationDelay: `${delay}s`,
        display: 'inline-block',
      }}
    />
  );
}
