const API_BASE = `${window.location.origin}/api`;

const mockRecordings = [
  {
    id: 'sample-recording-1',
    timestamp: 'Jan 1 10:00',
    duration: '01:00',
    transcript: 'Sample recording transcript for UI preview.'
  },
  {
    id: 'sample-recording-2',
    timestamp: 'Jan 2 14:30',
    duration: '00:45',
    transcript: 'Another sample transcript used for testing views.'
  }
];

const mockPrompts = [
  {
    id: 'v1.0',
    version: 'v1.0',
    name: '项目问题挖掘器',
    text: '你是一个专门服务数据科学家的项目教练。你的角色不是给答案，而是通过提问帮助用户更清晰地理解他们的项目困境...',
    usageCount: 5,
    avgRating: 3.8,
    isCurrent: true,
    createdAt: '2月5日 10:00'
  },
  {
    id: 'v1.1',
    version: 'v1.1',
    name: '项目问题挖掘器 - 强化具体性',
    text: '你是一个专门服务数据科学家的项目教练。每个问题必须引用用户在录音中提到的具体内容...',
    usageCount: 2,
    avgRating: 4.5,
    isCurrent: false,
    createdAt: '2月6日 15:30'
  }
];

const mockSessions = [
  {
    id: 'sample-session-1',
    timestamp: 'Jan 2 15:00',
    recordingCount: 2,
    rating: 4,
    tags: ['很有启发'],
    promptVersion: 'v1.0',
    conversation: [
      { role: 'ai', text: 'Sample question based on the selected recordings.' },
      { role: 'user', text: 'Sample user reply for preview.' }
    ],
    feedback: [
      { question: 'Sample question one?', score: 5, tags: ['很有启发'] }
    ]
  }
];

const FEEDBACK_TAGS = ['很有启发', '问到了盲区', '引导我思考行动', '太表面', '问错方向', '我已经想清楚了'];

const state = {
  currentTab: 'conversation',
  leftPanelMode: 'recordings',
  recordings: [],
  prompts: [],
  sessions: [],
  historySessions: [],
  historySessionId: null,
  selectedRecordings: new Set(),
  currentPromptId: '',
  conversation: [],
  conversationReadonly: false,
  promptLocked: false,
  userInput: '',
  showFeedback: false,
  selectedPromptDetailId: null,
  expandedSessionId: null,
  isEditing: false,
  editingPromptText: '',
  currentSessionId: null,
  currentSessionTitle: '',
  customTags: [], // Store custom tags added by user
  addingCustomTag: { index: null, value: '' }, // Track which question is adding a custom tag
  feedback: {
    overallRating: 0,
    questionFeedback: [],
    actionPlanned: null,
    actionDescription: ''
  },
  selectedRecordingDetailId: null, // For showing recording detail
  selectedHistoryDetailId: null, // For showing history detail
  leftPanelWidth: null, // Percentage width for left panel (stored in localStorage)
  selectedPrompts: new Set(), // For multi-select deletion of prompts
  selectedHistorySessions: new Set(), // For multi-select deletion of history sessions
  promptViewMode: 'active', // 'active' or 'archived'
  isLoading: false
};

const appEl = document.getElementById('app');

const api = {
  async getRecordings() {
    const res = await fetch(`${API_BASE}/recordings`);
    if (!res.ok) throw new Error('recordings fetch failed');
    return res.json();
  },
  async refreshRecordings() {
    const res = await fetch(`${API_BASE}/recordings/refresh`, { method: 'POST' });
    if (!res.ok) throw new Error('recordings refresh failed');
    return res.json();
  },
  async getPrompts() {
    const res = await fetch(`${API_BASE}/prompts`);
    if (!res.ok) throw new Error('prompts fetch failed');
    return res.json();
  },
  async getSessions(promptId) {
    const url = promptId ? `${API_BASE}/sessions?prompt_id=${encodeURIComponent(promptId)}` : `${API_BASE}/sessions`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('sessions fetch failed');
    return res.json();
  },
  async retestSession(sessionId, promptId) {
    const url = promptId
      ? `${API_BASE}/sessions/${sessionId}/retest?prompt_id=${encodeURIComponent(promptId)}`
      : `${API_BASE}/sessions/${sessionId}/retest`;
    const res = await fetch(url, { method: 'POST' });
    if (!res.ok) throw new Error('retest failed');
    return res.json();
  },
  async startConversation(payload) {
    const res = await fetch(`${API_BASE}/conversations/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const errorText = await res.text();
      let errorDetail = 'start conversation failed';
      try {
        const errorJson = JSON.parse(errorText);
        errorDetail = errorJson.detail || errorText;
      } catch {
        errorDetail = errorText || `HTTP ${res.status}`;
      }
      throw new Error(errorDetail);
    }
    return res.json();
  },
  async sendMessage(sessionId, payload) {
    const res = await fetch(`${API_BASE}/conversations/${sessionId}/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('send message failed');
    return res.json();
  },
  async submitFeedback(sessionId, payload) {
    const res = await fetch(`${API_BASE}/sessions/${sessionId}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('feedback failed');
    return res.json();
  },
  async createPrompt(payload) {
    const res = await fetch(`${API_BASE}/prompts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('create prompt failed');
    return res.json();
  },
  async updatePrompt(promptId, payload) {
    const res = await fetch(`${API_BASE}/prompts/${promptId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('update prompt failed');
    return res.json();
  },
  async clonePrompt(promptId, payload) {
    const res = await fetch(`${API_BASE}/prompts/${promptId}/clone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('clone prompt failed');
    return res.json();
  },
  async setCurrentPrompt(promptId) {
    const res = await fetch(`${API_BASE}/prompts/${promptId}/set-current`, { method: 'POST' });
    if (!res.ok) throw new Error('set current prompt failed');
    return res.json();
  },
  async deletePrompt(promptId) {
    const res = await fetch(`${API_BASE}/prompts/${promptId}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('delete prompt failed');
    return res.json();
  },
  async deleteSession(sessionId) {
    const res = await fetch(`${API_BASE}/sessions/${sessionId}`, { method: 'DELETE' });
    if (res.status === 404) {
      return { status: 'missing' };
    }
    if (!res.ok) throw new Error(`delete session failed: ${res.status}`);
    return res.json();
  },
  async archivePrompt(promptId) {
    const res = await fetch(`${API_BASE}/prompts/${promptId}/archive`, { method: 'POST' });
    if (!res.ok) throw new Error('archive prompt failed');
    return res.json();
  },
  async unarchivePrompt(promptId) {
    const res = await fetch(`${API_BASE}/prompts/${promptId}/unarchive`, { method: 'POST' });
    if (!res.ok) throw new Error('unarchive prompt failed');
    return res.json();
  }
};

async function loadInitialData() {
  // Load each resource independently so one failure doesn't cascade to others
  const [recordingsResult, promptsResult, historyResult] = await Promise.allSettled([
    api.getRecordings(),
    api.getPrompts(),
    api.getSessions()
  ]);

  if (recordingsResult.status === 'fulfilled') {
    state.recordings = recordingsResult.value;
  } else {
    console.warn('Failed to load recordings, using mock data:', recordingsResult.reason);
    state.recordings = mockRecordings;
  }

  if (promptsResult.status === 'fulfilled') {
    state.prompts = promptsResult.value;
  } else {
    console.warn('Failed to load prompts, using mock data:', promptsResult.reason);
    state.prompts = mockPrompts;
  }

  if (historyResult.status === 'fulfilled') {
    state.historySessions = historyResult.value;
  } else {
    console.warn('Failed to load sessions, using mock data:', historyResult.reason);
    state.historySessions = mockSessions;
  }

  state.currentPromptId = state.prompts.find(p => p.isCurrent)?.id || state.prompts[0]?.id || '';

  try {
    state.sessions = await api.getSessions(state.currentPromptId);
  } catch (err) {
    console.warn('Failed to load sessions for prompt, using mock data:', err);
    state.sessions = mockSessions;
  }

  // Clear selected recordings to avoid ID mismatch
  state.selectedRecordings.clear();
  // Load saved panel width
  const savedWidth = localStorage.getItem('leftPanelWidth');
  if (savedWidth) {
    state.leftPanelWidth = parseInt(savedWidth, 10);
  }
  renderApp();
}

async function refreshPrompts() {
  try {
    state.prompts = await api.getPrompts();
  } catch (err) {
    console.error('Failed to refresh prompts, keeping local state:', err);
  }
}

async function refreshHistorySessions() {
  try {
    state.historySessions = await api.getSessions();
  } catch (err) {
    state.historySessions = mockSessions;
  }
}

function findSessionById(sessionId) {
  return (
    state.historySessions.find(item => item.id === sessionId) ||
    state.sessions.find(item => item.id === sessionId)
  );
}

function setState(patch) {
  Object.assign(state, patch);
  renderApp();
}

function renderStars(activeCount, sizeClass = 'star') {
  return [1, 2, 3, 4, 5]
    .map(score => `<i data-lucide="star" class="${sizeClass} ${score <= activeCount ? 'active' : ''}" data-score="${score}"></i>`)
    .join('');
}

function renderHeader() {
  return `
    <div class="header">
      <div class="header-title">微表达 AI实验平台</div>
      <div class="tab-buttons">
        <button class="tab-button ${state.currentTab === 'conversation' ? 'active' : ''}" data-action="switch-tab" data-tab="conversation">对话实验</button>
        <button class="tab-button ${state.currentTab === 'prompts' ? 'active' : ''}" data-action="switch-tab" data-tab="prompts">Prompt管理</button>
      </div>
    </div>
  `;
}

function renderRecordings() {
  const hasSelection = state.selectedRecordings.size > 0;
  return `
    ${hasSelection ? `
      <div class="recording-selection-header sticky-selection-header">
        <span>已选择 ${state.selectedRecordings.size} 项</span>
        <button class="link-button delete-link" data-action="delete-selected-recordings" style="color: #ff6b6b; margin-right: 8px;">删除选中</button>
        <button class="link-button" data-action="clear-recording-selection">取消选择</button>
      </div>
    ` : ''}
    ${state.recordings
      .map(rec => {
        const selected = state.selectedRecordings.has(rec.id);
        const title = rec.title || rec.timestamp; // Use title if available, fallback to timestamp
        return `
          <div class="recording-item ${selected ? 'selected' : ''}" data-action="toggle-recording-item" data-id="${rec.id}">
            <div class="recording-meta">
              <input type="checkbox" id="recording-checkbox-${rec.id}" name="recording-${rec.id}" ${selected ? 'checked' : ''} data-action="toggle-recording" data-id="${rec.id}" />
              <div class="recording-content" data-action="view-recording-detail" data-id="${rec.id}">
                <span class="recording-title">${title}</span>
                <span class="recording-duration">${rec.duration}</span>
              </div>
            </div>
            <div class="recording-text line-clamp-2" data-action="view-recording-detail" data-id="${rec.id}">${rec.transcript || ''}</div>
          </div>
        `;
      })
      .join('')}
  `;
}

function cleanTitleSource(text) {
  if (!text) return '';
  const lines = text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .filter(line => !line.startsWith('#'))
    .filter(line => !line.startsWith('标题'))
    .filter(line => line !== '关键问题总结' && line !== '### 关键问题总结');
  const candidate = lines[0] || text.trim();
  return candidate.replace(/^#+\s*/, '').trim();
}

function getSessionTitle(session) {
  const title = session?.title ? session.title.trim() : '';
  if (title) return title;
  return generateHistoryTitle(session);
}

function generateHistoryTitle(session) {
  const conversation = session.conversation || [];
  if (conversation.length === 0) {
    return '无对话内容';
  }
  const firstAIMessage = conversation.find(msg => msg.role === 'ai');
  if (firstAIMessage && firstAIMessage.text) {
    const cleanText = cleanTitleSource(firstAIMessage.text);
    const firstSentence = cleanText.split(/[。！？\n]/)[0];
    if (firstSentence.length > 0) {
      return firstSentence;
    }
    return cleanText;
  }
  return '对话记录';
}

function renderHistoryList() {
  if (!state.historySessions.length) {
    return `<div class="panel-subtitle">暂无历史对话</div>`;
  }
  const hasSelection = state.selectedHistorySessions && state.selectedHistorySessions.size > 0;
  return `
    ${hasSelection ? `
      <div class="history-selection-header sticky-selection-header">
        <span>已选择 ${state.selectedHistorySessions.size} 项</span>
        <button class="link-button delete-link" data-action="delete-selected-history" style="color: #ff6b6b; margin-right: 8px;">删除选中</button>
        <button class="link-button" data-action="clear-history-selection">取消选择</button>
      </div>
    ` : ''}
    ${state.historySessions
      .map(session => {
        const active = state.historySessionId === session.id;
        const selected = state.selectedHistorySessions && state.selectedHistorySessions.has(session.id);
        const ratingVal = session.rating || 0;
        const title = getSessionTitle(session);
        const hasFeedback = session.hasFeedback !== undefined
          ? session.hasFeedback
          : Boolean(session.rating || (session.feedback && session.feedback.length));
        const feedbackLabel = hasFeedback ? '已评价' : '待评价';
        const feedbackClass = hasFeedback ? 'done' : 'pending';
        return `
          <div class="recording-item ${active ? 'selected' : ''} ${selected ? 'multi-selected' : ''}" data-action="toggle-history-item" data-id="${session.id}">
            <div class="recording-meta">
              <input type="checkbox" id="history-checkbox-${session.id}" name="history-${session.id}" ${selected ? 'checked' : ''} data-action="toggle-history-select" data-id="${session.id}" />
              <div class="recording-content" data-action="view-history-in-panel" data-id="${session.id}">
                <span class="recording-title">${title}</span>
                <span class="recording-time-subtitle">${session.timestamp}</span>
              </div>
              <button class="delete-btn-small" data-action="delete-history" data-id="${session.id}" onclick="event.stopPropagation();" title="删除">
                <i data-lucide="trash-2"></i>
              </button>
            </div>
            <div class="recording-text" style="font-size:13px;margin-left:0;" data-action="view-history-in-panel" data-id="${session.id}">
              ${session.recordingCount || 0} 条录音 · ${ratingVal ? `${ratingVal}/5 分` : '未评分'} ·
              <span class="history-feedback-badge ${feedbackClass}">${feedbackLabel}</span>
            </div>
            <div class="history-actions">
              <button class="ghost-button small" data-action="continue-session" data-id="${session.id}" onclick="event.stopPropagation();">继续对话</button>
            </div>
          </div>
        `;
      })
      .join('')}
  `;
}

function renderConversationMessages() {
  if (!state.conversation.length) {
    return `
      <div class="empty-state">
        <div>
          <i data-lucide="message-square"></i>
          <div>选择录音并开始新对话</div>
        </div>
      </div>
    `;
  }
  const titleBanner = state.currentSessionTitle
    ? `<div class="conversation-title-banner"><span>${state.currentSessionTitle}</span></div>`
    : '';
  const messages = state.conversation
    .map(msg => {
      const refs = msg.recordingRefs?.length ? `<div class="bubble-ref">基于录音: ${msg.recordingRefs.join(', ')}</div>` : '';
      return `
        <div class="bubble-row ${msg.role}">
          <div class="bubble ${msg.role}">
            ${msg.text}
            ${refs}
          </div>
        </div>
      `;
    })
    .join('');
  return `${titleBanner}${messages}`;
}

function renderRecordingDetail() {
  const recording = state.recordings.find(r => r.id === state.selectedRecordingDetailId);
  if (!recording) return '';
  const title = recording.title || recording.timestamp;
  const transcript = recording.polishedTranscript || recording.transcript || '';
  return `
    <div class="recording-detail-modal">
      <div class="recording-detail-content">
        <div class="recording-detail-header">
          <div>
            <div class="recording-detail-title">${title}</div>
            <div class="recording-detail-meta">
              <span>${recording.timestamp}</span>
              <span>·</span>
              <span>${recording.duration}</span>
            </div>
          </div>
          <button class="icon-button" data-action="close-recording-detail"><i data-lucide="x"></i></button>
        </div>
        <div class="recording-detail-body">
          <div class="recording-detail-text">${transcript || '暂无转写内容'}</div>
        </div>
        <div class="recording-detail-actions">
          <button class="ghost-button" data-action="close-recording-detail">关闭</button>
          <button class="primary-button" data-action="select-recording-from-detail" data-id="${recording.id}">选择此录音</button>
        </div>
      </div>
    </div>
  `;
}

function renderHistoryDetail() {
  const session = state.historySessions.find(s => s.id === state.selectedHistoryDetailId);
  if (!session) return '';
  const conversation = session.conversation || [];
  const ratingVal = session.rating || 0;
  return `
    <div class="recording-detail-modal">
      <div class="recording-detail-content">
        <div class="recording-detail-header">
          <div>
            <div class="recording-detail-title">对话历史详情</div>
            <div class="recording-detail-meta">
              <span>${session.timestamp}</span>
              <span>·</span>
              <span>${session.recordingCount || 0} 条录音</span>
              <span>·</span>
              <span>${ratingVal ? `${ratingVal}/5 分` : '未评分'}</span>
            </div>
          </div>
          <button class="icon-button" data-action="close-history-detail"><i data-lucide="x"></i></button>
        </div>
        <div class="recording-detail-body">
          <div class="history-detail-conversation">
            ${conversation.length ? conversation.map(msg => `
              <div class="history-detail-message ${msg.role}">
                <div class="history-detail-message-role">${msg.role === 'ai' ? 'AI' : '用户'}</div>
                <div class="history-detail-message-text">${msg.text}</div>
              </div>
            `).join('') : '<div class="muted">暂无对话内容</div>'}
          </div>
        </div>
        <div class="recording-detail-actions">
          <button class="ghost-button" data-action="close-history-detail">关闭</button>
          <button class="primary-button" data-action="continue-session-from-detail" data-id="${session.id}">继续对话</button>
        </div>
      </div>
    </div>
  `;
}

function renderConversationTab() {
  const currentPrompt = state.prompts.find(p => p.id === state.currentPromptId) || state.prompts[0];
  const isPromptLocked = state.conversationReadonly || (state.currentSessionId && state.promptLocked);
  const panelWidth = state.leftPanelWidth || 22;
  return `
    <div class="main-content">
      <div class="panel-left" style="width: ${panelWidth}%;">
        <div class="panel-header">
        <div class="panel-header-row">
          <div class="panel-title">数据面板</div>
          <div>
            <button class="link-button" data-action="refresh-recordings">刷新数据</button>
          </div>
        </div>
          <div class="panel-subtitle">录音与历史对话切换</div>
          <div class="panel-tabs">
            <button class="panel-tab ${state.leftPanelMode === 'recordings' ? 'active' : ''}" data-action="switch-left-panel" data-mode="recordings">录音列表</button>
            <button class="panel-tab ${state.leftPanelMode === 'history' ? 'active' : ''}" data-action="switch-left-panel" data-mode="history">对话历史</button>
          </div>
        </div>
        <div class="recordings-list">
          ${state.leftPanelMode === 'recordings' ? renderRecordings() : renderHistoryList()}
        </div>
      </div>
      <div class="panel-resizer" data-action="resize-panel"></div>
      <div class="panel-right">
        <div class="toolbar">
          <div class="toolbar-left">
            <span class="toolbar-label">当前Prompt:</span>
            <select id="prompt-select" name="prompt-select" class="prompt-select" data-action="change-prompt" ${isPromptLocked ? 'disabled' : ''}>
              ${state.prompts
                .map(
                  prompt =>
                    `<option value="${prompt.id}" ${prompt.id === currentPrompt?.id ? 'selected' : ''}>${prompt.version} - ${prompt.name}</option>`
                )
                .join('')}
            </select>
            ${isPromptLocked ? '<span class="toolbar-hint">已锁定</span>' : ''}
          </div>
          <div class="toolbar-actions">
            <button class="primary-button ${state.leftPanelMode === 'history' ? 'disabled' : ''}" data-action="start-conversation">开始新对话</button>
            ${state.conversation.length ? '<button class="secondary-button" data-action="open-feedback">结束并评价</button>' : ''}
          </div>
        </div>
        ${
          state.conversationReadonly
            ? '<div class="history-banner">当前为历史对话预览，只读模式</div>'
            : ''
        }
        <div class="conversation-area">
          ${renderConversationMessages()}
        </div>
        ${
          state.conversation.length && !state.conversationReadonly
            ? `
        <div class="input-area">
          <div class="input-area-inner">
            <textarea id="chat-input" name="chat-input" rows="1" class="chat-input" placeholder="输入你的回答..." data-action="input-message">${state.userInput}</textarea>
            <button class="send-btn" data-action="send-message"><i data-lucide="arrow-up"></i></button>
          </div>
        </div>`
            : ''
        }
      </div>
    </div>
  `;
}

function renderPromptCards() {
  const hasSelection = state.selectedPrompts.size > 0;
  const activePrompts = state.prompts.filter(p => !p.archived);
  const archivedPrompts = state.prompts.filter(p => p.archived);
  const displayedPrompts = state.promptViewMode === 'archived' ? archivedPrompts : activePrompts;
  
  return `
    <div class="prompt-view-tabs">
      <button class="prompt-view-tab ${state.promptViewMode === 'active' ? 'active' : ''}" data-action="switch-prompt-view" data-mode="active">
        活跃 (${activePrompts.length})
      </button>
      <button class="prompt-view-tab ${state.promptViewMode === 'archived' ? 'active' : ''}" data-action="switch-prompt-view" data-mode="archived">
        归档 (${archivedPrompts.length})
      </button>
    </div>
    ${hasSelection ? `
      <div class="prompt-list-header">
        <span>已选择 ${state.selectedPrompts.size} 项</span>
        <button class="ghost-button" data-action="${state.promptViewMode === 'archived' ? 'delete-selected-prompts' : 'archive-selected-prompts'}" style="color: #ff6b6b;">
          ${state.promptViewMode === 'archived' ? '删除选中' : '归档选中'}
        </button>
        <button class="link-button" data-action="clear-prompt-selection">取消选择</button>
      </div>
    ` : ''}
    <div class="prompt-list">
      ${displayedPrompts.length === 0 ? `
        <div class="panel-subtitle" style="padding: 40px; text-align: center;">
          ${state.promptViewMode === 'archived' ? '暂无归档的Prompt' : '暂无活跃的Prompt'}
        </div>
      ` : displayedPrompts
        .map(prompt => {
          const selected = state.selectedPrompts.has(prompt.id);
          const preview = prompt.text ? (prompt.text.length > 150 ? prompt.text.substring(0, 150) + '...' : prompt.text) : '';
          return `
            <div class="prompt-list-item ${prompt.isCurrent ? 'current' : ''} ${selected ? 'selected' : ''}" data-action="toggle-prompt-item" data-id="${prompt.id}">
              <input type="checkbox" id="prompt-checkbox-${prompt.id}" name="prompt-${prompt.id}" ${selected ? 'checked' : ''} data-action="toggle-prompt-select" data-id="${prompt.id}" />
              <div class="prompt-list-item-content" data-action="open-prompt-detail" data-id="${prompt.id}">
                <div class="prompt-list-item-header">
                  <div class="prompt-list-item-main">
                    <div class="prompt-list-item-title">
                      <span class="prompt-version">${prompt.version}</span>
                      <span class="prompt-name">${prompt.name}</span>
                      ${prompt.isCurrent ? '<span class="prompt-badge">当前使用</span>' : ''}
                    </div>
                    <div class="prompt-list-item-meta">
                      <span>已用于 ${prompt.usageCount || 0} 次对话</span>
                      <span>·</span>
                      <span>${renderStars(Math.round(prompt.avgRating || 0), 'star-small')}</span>
                      <span>平均 ${(prompt.avgRating || 0).toFixed(1)} 分</span>
                      <span>·</span>
                      <span>创建于 ${prompt.createdAt}</span>
                    </div>
                  </div>
                </div>
                ${preview ? `<div class="prompt-list-item-preview">${preview}</div>` : ''}
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderPromptDetail() {
  const prompt = state.prompts.find(p => p.id === state.selectedPromptDetailId);
  if (!prompt) return '';
  const sessions = state.sessions || [];
  return `
    <div class="detail-view">
      <div class="detail-left">
        <div class="detail-header">
          <div>
            <div class="detail-title">${prompt.version} - ${prompt.name}</div>
            <div class="detail-subtitle">创建于 ${prompt.createdAt}</div>
          </div>
          <button class="icon-button" data-action="close-prompt-detail"><i data-lucide="x"></i></button>
        </div>
        <div class="detail-body">
          ${
            state.isEditing
              ? `<textarea id="edit-prompt-text" name="edit-prompt-text" class="text-area" rows="16" data-action="edit-prompt-text">${state.editingPromptText}</textarea>`
              : `<div class="prompt-text">${prompt.text}</div>`
          }
        </div>
        <div class="detail-actions">
          ${
            state.isEditing
              ? `
              <button class="primary-button" data-action="save-prompt-text">保存修改</button>
              <button class="ghost-button" data-action="create-version-from-edit">创建新版本</button>
              <button class="ghost-button" data-action="cancel-edit">取消</button>
          `
              : `
              <button class="ghost-button" data-action="start-edit"><i data-lucide="edit-2"></i> 编辑</button>
          `
          }
        </div>
      </div>
      <div class="detail-right">
        <div class="session-header">
          <div class="panel-title">历史对话 (${sessions.length})</div>
          <div class="panel-subtitle">使用此Prompt版本的对话记录</div>
        </div>
        <div class="session-list">
          ${sessions
            .map(session => {
              const expanded = state.expandedSessionId === session.id;
              const conv = session.conversation || [];
              const aiMessages = conv.filter(m => m.role === 'ai');
              const userMessages = conv.filter(m => m.role === 'user');
              const summaryText = aiMessages[0]?.text || '';
              const userReplyText = userMessages[0]?.text || '';
              const truncate = (text, len) => text.length > len ? text.slice(0, len) + '...' : text;
              const truncateSummary = text => text.length > 10 ? text.slice(0, 10) : text;
              const ratingVal = session.rating || 0;
              return `
                <div class="session-card ${expanded ? 'expanded' : ''}">
                  <div class="session-card-header" data-action="toggle-session" data-id="${session.id}">
                    <div class="session-meta">
                      <div class="panel-title">
                        <i data-lucide="${expanded ? 'chevron-down' : 'chevron-right'}"></i>
                        ${session.timestamp}
                      </div>
                      <div style="display:flex;align-items:center;gap:8px;">
                        ${ratingVal ? `<span class="session-rating-badge"><i data-lucide="star"></i> ${ratingVal}/5</span>` : '<span class="muted">未评分</span>'}
                        <span class="muted">${session.recordingCount || 0} 条录音</span>
                      </div>
                    </div>
                    ${(session.tags || []).length ? `<div class="session-tags">${session.tags.map(t => `<span class="tag" style="pointer-events:none;font-size:11px;padding:2px 8px;">${t}</span>`).join('')}</div>` : ''}
                    ${!expanded ? `
                    <div class="session-preview">
                      ${summaryText ? `<div class="session-preview-label">AI 摘要</div><div class="session-preview-text">${truncateSummary(summaryText)}</div>` : ''}
                      ${userReplyText ? `<div class="session-preview-label">用户回复</div><div class="session-preview-text">${truncate(userReplyText, 100)}</div>` : ''}
                    </div>` : ''}
                  </div>
                  ${
                    expanded
                      ? `
                    <div class="session-conversation">
                      ${conv.length ? conv
                        .map(
                          msg => `
                        <div class="session-message ${msg.role === 'user' ? 'user' : ''}">
                          <div class="muted" style="font-weight:600;margin-bottom:4px;">${msg.role === 'ai' ? 'AI' : '用户'}</div>
                          <div style="white-space:pre-wrap;word-wrap:break-word;">${msg.text}</div>
                        </div>`
                        )
                        .join('') : '<div class="session-message"><div class="muted">暂无对话内容</div></div>'}
                    </div>
                    <div class="session-footer">
                      <button class="ghost-button" data-action="continue-session" data-id="${session.id}">
                        <i data-lucide="message-square"></i>
                        继续对话
                      </button>
                      <button class="ghost-button" data-action="retest-session" data-id="${session.id}">
                        <i data-lucide="play"></i>
                        用当前版本重新测试
                      </button>
                    </div>
                  `
                      : ''
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    </div>
  `;
}

function renderPromptTab() {
  if (state.selectedPromptDetailId) {
    return renderPromptDetail();
  }
  return `
    <div class="prompt-grid">
      <div class="prompt-grid-inner">
        <div class="prompt-grid-header">
          <div class="prompt-grid-title">Prompt版本管理</div>
          <button class="primary-button" data-action="create-prompt"><i data-lucide="plus"></i> 创建新Prompt</button>
        </div>
        ${renderPromptCards()}
      </div>
    </div>
  `;
}

function renderFeedbackModal() {
  if (!state.showFeedback) return '';
  const questions = (state.conversation || []).filter(msg => msg.role === 'ai').slice(0, 3);
  return `
    <div class="modal">
      <div class="modal-card">
        <div class="detail-header">
          <div class="detail-title">对话反馈</div>
          <button class="icon-button" data-action="close-feedback"><i data-lucide="x"></i></button>
        </div>
        <div class="modal-body">
          <div>
            <div class="panel-title">整体评分</div>
            <div class="rating-row" data-action="overall-rating">
              ${[1, 2, 3, 4, 5]
                .map(
                  score => `<button class="icon-button" data-score="${score}">
                      <i data-lucide="star" class="star ${score <= state.feedback.overallRating ? 'active' : ''}"></i>
                    </button>`
                )
                .join('')}
            </div>
          </div>
          <div>
            <div class="panel-title">针对每个问题的反馈</div>
            ${questions
              .map((q, index) => {
                const feedback = state.feedback.questionFeedback[index] || { score: 0, tags: [], text: '' };
                return `
                  <div class="prompt-text">
                    <div><strong>问题 ${index + 1}:</strong> ${q.text}</div>
                    <div class="muted" style="margin-top:10px;">有用性评分</div>
                    <div class="rating-row" data-action="question-rating" data-index="${index}">
                      ${[1, 2, 3, 4, 5]
                        .map(
                          score => `<button class="icon-button" data-score="${score}">
                              <i data-lucide="star" class="star ${score <= (feedback.score || 0) ? 'active' : ''}"></i>
                            </button>`
                        )
                        .join('')}
                    </div>
                    <div class="muted" style="margin-top:10px;">反馈标签（可多选）</div>
                    <div class="tag-list">
                      ${FEEDBACK_TAGS.map(
                        tag => `<button class="tag ${(feedback.tags || []).includes(tag) ? 'active' : ''}" data-action="toggle-tag" data-index="${index}" data-tag="${tag}">${tag}</button>`
                      ).join('')}
                      ${state.customTags.map(
                        tag => `<button class="tag ${(feedback.tags || []).includes(tag) ? 'active' : ''}" data-action="toggle-tag" data-index="${index}" data-tag="${tag}">${tag}</button>`
                      ).join('')}
                      ${state.addingCustomTag.index === index ? `
                        <div style="display:inline-flex;align-items:center;gap:4px;">
                          <input type="text" id="custom-tag-input-${index}" name="custom-tag-${index}" class="tag-input" data-action="custom-tag-input" data-index="${index}" placeholder="输入新标签..." value="${state.addingCustomTag.value}" style="padding:4px 8px;border:1px solid #d0d5dd;border-radius:999px;font-size:14px;min-width:120px;outline:none;">
                          <button class="tag tag-add" data-action="submit-custom-tag" data-index="${index}" style="background:#2f80ed;color:#fff;border-color:#2f80ed;">✓</button>
                          <button class="tag tag-add" data-action="cancel-add-custom-tag" data-index="${index}" style="background:#98a2b3;color:#fff;border-color:#98a2b3;">✕</button>
                        </div>
                      ` : `
                        <button class="tag tag-add" data-action="start-add-custom-tag" data-index="${index}" style="background:#f0f2f5;color:#667085;border-color:#d0d5dd;">+</button>
                      `}
                    </div>
                    <div class="muted" style="margin-top:10px;">补充说明（可选）</div>
                    <textarea id="question-text-${index}" name="question-text-${index}" class="text-area" rows="2" data-action="question-text" data-index="${index}">${feedback.text || ''}</textarea>
                  </div>
                `;
              })
              .join('')}
          </div>
          <div>
            <div class="panel-title">这次对话后，你是否计划采取某些行动？</div>
            <div class="rating-row" style="margin:10px 0;">
              <button class="ghost-button ${state.feedback.actionPlanned === 'yes' ? 'active' : ''}" data-action="set-action" data-value="yes">是</button>
              <button class="ghost-button ${state.feedback.actionPlanned === 'no' ? 'active' : ''}" data-action="set-action" data-value="no">否</button>
            </div>
            <textarea id="action-description" name="action-description" class="text-area" rows="3" placeholder="简单描述你打算做什么..." data-action="action-description">${state.feedback.actionDescription || ''}</textarea>
          </div>
        </div>
        <div class="modal-actions">
          <button class="ghost-button" data-action="close-feedback">取消</button>
          <button class="primary-button" data-action="submit-feedback">提交反馈</button>
        </div>
      </div>
    </div>
  `;
}

function renderApp() {
  // Save scroll position before rendering
  const modalBody = document.querySelector('.modal-body');
  const sessionList = document.querySelector('.session-list');
  const recordingsList = document.querySelector('.recordings-list');
  const scrollPositions = {
    modalBody: modalBody ? modalBody.scrollTop : 0,
    sessionList: sessionList ? sessionList.scrollTop : 0,
    recordingsList: recordingsList ? recordingsList.scrollTop : 0
  };
  
  appEl.innerHTML = `
    ${renderHeader()}
    ${state.currentTab === 'conversation' ? renderConversationTab() : renderPromptTab()}
    ${renderFeedbackModal()}
    ${state.selectedRecordingDetailId ? renderRecordingDetail() : ''}
    ${state.selectedHistoryDetailId ? renderHistoryDetail() : ''}
    ${state.isLoading ? renderLoadingOverlay() : ''}
  `;
  if (window.lucide) {
    window.lucide.createIcons();
  }
  adjustInputHeight();
  
  // Setup panel resizer
  setupPanelResizer();
  
  // Restore scroll positions after rendering
  setTimeout(() => {
    const newModalBody = document.querySelector('.modal-body');
    const newSessionList = document.querySelector('.session-list');
    const newRecordingsList = document.querySelector('.recordings-list');
    if (newModalBody && scrollPositions.modalBody > 0) {
      newModalBody.scrollTop = scrollPositions.modalBody;
    }
    if (newSessionList && scrollPositions.sessionList > 0) {
      newSessionList.scrollTop = scrollPositions.sessionList;
    }
    if (newRecordingsList && scrollPositions.recordingsList > 0) {
      newRecordingsList.scrollTop = scrollPositions.recordingsList;
    }
  }, 0);
}

function renderLoadingOverlay() {
  return `
    <div class="loading-overlay">
      <div class="loading-card">
        <div class="spinner"></div>
        <div class="loading-text">正在生成，请稍候...</div>
      </div>
    </div>
  `;
}

function setupPanelResizer() {
  const resizer = document.querySelector('.panel-resizer');
  const leftPanel = document.querySelector('.panel-left');
  const rightPanel = document.querySelector('.panel-right');
  if (!resizer || !leftPanel || !rightPanel) return;
  
  let isResizing = false;
  
  resizer.addEventListener('mousedown', (e) => {
    isResizing = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    e.preventDefault();
  });
  
  document.addEventListener('mousemove', (e) => {
    if (!isResizing) return;
    const containerWidth = document.querySelector('.main-content').offsetWidth;
    const newWidth = (e.clientX / containerWidth) * 100;
    const minWidth = 15; // 15% minimum
    const maxWidth = 50; // 50% maximum
    const clampedWidth = Math.max(minWidth, Math.min(maxWidth, newWidth));
    leftPanel.style.width = `${clampedWidth}%`;
    state.leftPanelWidth = clampedWidth;
    localStorage.setItem('leftPanelWidth', clampedWidth.toString());
  });
  
  document.addEventListener('mouseup', () => {
    if (isResizing) {
      isResizing = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
  });
}

function resetFeedback() {
  state.feedback = {
    overallRating: 0,
    questionFeedback: [],
    actionPlanned: null,
    actionDescription: ''
  };
}

function toggleRecording(id) {
  if (!id) return;
  if (state.selectedRecordings.has(id)) {
    state.selectedRecordings.delete(id);
  } else {
    state.selectedRecordings.add(id);
  }
  renderApp();
}

function adjustInputHeight() {
  const textarea = document.querySelector('.chat-input');
  if (!textarea) return;
  textarea.style.height = 'auto';
  textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`;
}

async function handleStartConversation() {
  // Debug: log state before checking
  console.log('handleStartConversation called');
  console.log('selectedRecordings size:', state.selectedRecordings.size);
  console.log('selectedRecordings contents:', Array.from(state.selectedRecordings));
  console.log('currentPromptId:', state.currentPromptId);
  console.log('available recordings:', state.recordings.map(r => ({ id: r.id, timestamp: r.timestamp })));
  
  if (!state.selectedRecordings.size) {
    window.alert('请先选择至少一条录音');
    return;
  }

  let recordingIds = Array.from(state.selectedRecordings);
  // Debug: log selected recording IDs
  console.log('Selected recording IDs:', recordingIds);
  console.log('Available recordings:', state.recordings.map(r => ({ id: r.id, timestamp: r.timestamp })));

  const availableRecordingIds = new Set(state.recordings.map(r => r.id));
  const validRecordingIds = recordingIds.filter(id => availableRecordingIds.has(id));
  if (validRecordingIds.length === 0) {
    window.alert('当前选择的录音已失效，请刷新录音列表后重试');
    return;
  }
  if (validRecordingIds.length !== recordingIds.length) {
    console.warn('Some selected recordings are missing in current list:', recordingIds);
    recordingIds = validRecordingIds;
  }

  // Double-check that we have recording IDs before making the API call
  if (!recordingIds || recordingIds.length === 0) {
    window.alert('请先选择至少一条录音');
    return;
  }

  if (!state.currentPromptId) {
    window.alert('请先选择一个Prompt');
    return;
  }

  const payload = {
    prompt_id: state.currentPromptId,
    recording_ids: recordingIds
  };
  
  console.log('Sending payload:', JSON.stringify(payload, null, 2));

  state.isLoading = true;
  renderApp();
  try {
    const response = await api.startConversation(payload);
    state.currentSessionId = response.session_id;
    state.conversation = [response.message];
    state.conversationReadonly = false;
    state.promptLocked = true; // Lock prompt immediately when conversation starts
    state.userInput = '';
    state.selectedRecordings.clear();
    state.currentSessionTitle = response.title || generateHistoryTitle({ conversation: [response.message] });
    resetFeedback();
  } catch (err) {
    console.error('Start conversation error:', err);
    const errorMsg = err.message || '未知错误';
    if (errorMsg.includes('Failed to fetch') || errorMsg.includes('NetworkError')) {
      window.alert('无法连接到后端服务器，请确认后端已启动（运行 python run.py）');
    } else if (errorMsg.includes('503') || errorMsg.includes('AI_BUILDER_TOKEN')) {
      window.alert('AI_BUILDER_TOKEN 未设置，请检查 .env 文件');
    } else if (errorMsg.includes('No recordings selected') || errorMsg.includes('recording_ids is empty')) {
      window.alert('请先选择至少一条录音');
    } else {
      window.alert(`对话启动失败: ${errorMsg}`);
    }
  } finally {
    state.isLoading = false;
  }
  renderApp();
}

async function handleSendMessage() {
  if (!state.userInput.trim()) return;
  if (!state.currentSessionId) {
    window.alert('请先开始新对话');
    return;
  }
  const userMessage = { role: 'user', text: state.userInput.trim() };
  state.conversation = [...state.conversation, userMessage];
  state.promptLocked = true;
  state.userInput = '';
  renderApp();

  state.isLoading = true;
  renderApp();
  try {
    if (state.currentSessionId) {
      const response = await api.sendMessage(state.currentSessionId, { text: userMessage.text });
      state.conversation = [...state.conversation, response.message];
      renderApp();
      return;
    }
  } catch (err) {
    window.alert('发送失败，请确认后端与AI_BUILDER_TOKEN配置');
  } finally {
    state.isLoading = false;
    renderApp();
  }
}

async function submitFeedback() {
  const questions = (state.conversation || []).filter(msg => msg.role === 'ai').slice(0, 3);
  const payload = {
    overall_rating: state.feedback.overallRating,
    action_planned: state.feedback.actionPlanned === 'yes',
    action_description: state.feedback.actionDescription,
    question_feedback: state.feedback.questionFeedback.map((fb, index) => ({
      question_order: index + 1,
      question_text: fb.questionText || questions[index]?.text || '',
      usefulness_score: fb.score,
      feedback_tags: fb.tags || [],
      feedback_text: fb.text || ''
    }))
  };

  try {
    if (state.currentSessionId) {
      await api.submitFeedback(state.currentSessionId, payload);
    }
    window.alert('反馈已保存');
    state.showFeedback = false;
    // Don't clear currentSessionId or promptLocked - allow user to edit feedback again
    await refreshHistorySessions();
    renderApp();
  } catch (err) {
    window.alert('反馈保存失败，请检查后端连接');
    state.showFeedback = false;
    renderApp();
  }
}

document.body.addEventListener('click', async event => {
  // First check if clicking inside a session-card-header
  const sessionHeader = event.target.closest('.session-card-header[data-action="toggle-session"]');
  if (sessionHeader) {
    // If clicking inside session-card-header, use it as the target
    const sessionId = sessionHeader.dataset.id;
    if (sessionId) {
      event.preventDefault();
      event.stopPropagation();
      state.expandedSessionId = state.expandedSessionId === sessionId ? null : sessionId;
      renderApp();
      // Scroll to the expanded session after rendering
      if (state.expandedSessionId === sessionId) {
        setTimeout(() => {
          const card = sessionHeader.closest('.session-card');
          if (card) {
            const sessionList = card.closest('.session-list');
            if (sessionList) {
              const cardRect = card.getBoundingClientRect();
              const listRect = sessionList.getBoundingClientRect();
              const footer = card.querySelector('.session-footer');
              const footerRect = footer ? footer.getBoundingClientRect() : null;
              
              // Calculate if we need to scroll
              const cardTop = cardRect.top - listRect.top + sessionList.scrollTop;
              const cardBottom = cardRect.bottom - listRect.top + sessionList.scrollTop;
              const visibleTop = sessionList.scrollTop;
              const visibleBottom = sessionList.scrollTop + listRect.height;
              
              // If card is not fully visible, scroll to show it
              if (cardTop < visibleTop) {
                sessionList.scrollTo({ top: cardTop - 20, behavior: 'smooth' });
              } else if (cardBottom > visibleBottom) {
                // Ensure footer is visible
                if (footerRect && footerRect.bottom > listRect.bottom) {
                  const scrollAmount = footerRect.bottom - listRect.bottom + 20;
                  sessionList.scrollTo({ top: sessionList.scrollTop + scrollAmount, behavior: 'smooth' });
                }
              }
            } else {
              // Fallback to scrollIntoView
              card.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }
        }, 150);
      }
      return;
    }
  }
  
  // Otherwise, use the normal event delegation
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;

  if (action === 'switch-tab') {
    setState({
      currentTab: target.dataset.tab,
      selectedPromptDetailId: null,
      conversationReadonly: false,
      leftPanelMode: 'recordings'
    });
  }
  if (action === 'switch-left-panel') {
    state.leftPanelMode = target.dataset.mode;
    if (state.leftPanelMode === 'history') {
      await refreshHistorySessions();
    } else {
      state.historySessionId = null;
      state.conversationReadonly = false;
    }
    renderApp();
  }
  if (action === 'toggle-recording') {
    event.stopPropagation();
    toggleRecording(target.dataset.id);
  }
  if (action === 'toggle-recording-item') {
    // Click anywhere on the recording item to toggle selection
    // But don't toggle if clicking on checkbox, button, or detail link
    if (event.target.closest('input[type="checkbox"]') || 
        event.target.closest('button') || 
        event.target.closest('[data-action="view-recording-detail"]') ||
        event.target.tagName === 'INPUT' ||
        event.target.tagName === 'BUTTON') {
      return; // Let other handlers deal with these
    }
    toggleRecording(target.dataset.id);
  }
  if (action === 'clear-recording-selection') {
    state.selectedRecordings.clear();
    renderApp();
  }
  if (action === 'view-recording-detail') {
    state.selectedRecordingDetailId = target.dataset.id;
    renderApp();
  }
  if (action === 'close-recording-detail') {
    state.selectedRecordingDetailId = null;
    renderApp();
  }
  if (action === 'select-recording-from-detail') {
    toggleRecording(target.dataset.id);
    state.selectedRecordingDetailId = null;
    renderApp();
  }
  if (action === 'view-history-detail') {
    state.selectedHistoryDetailId = target.dataset.id;
    renderApp();
  }
  if (action === 'close-history-detail') {
    state.selectedHistoryDetailId = null;
    renderApp();
  }
  if (action === 'continue-session-from-detail') {
    const session = state.historySessions.find(s => s.id === target.dataset.id);
    if (!session) return;
    const prompt = state.prompts.find(item => item.id === session.promptId) ||
      state.prompts.find(item => item.version === session.promptVersion);
    if (prompt) {
      state.currentPromptId = prompt.id;
    }
    state.currentTab = 'conversation';
    state.leftPanelMode = 'history';
    state.historySessionId = session.id;
    state.currentSessionId = session.id;
    state.conversation = session.conversation || [];
    state.conversationReadonly = false;
    state.promptLocked = true;
    state.userInput = '';
    state.currentSessionTitle = getSessionTitle(session);
    state.selectedHistoryDetailId = null;
    renderApp();
  }
  if (action === 'delete-selected-recordings') {
    if (state.selectedRecordings.size === 0) return;
    if (!window.confirm(`确定要删除选中的 ${state.selectedRecordings.size} 条录音吗？`)) return;
    state.recordings = state.recordings.filter(r => !state.selectedRecordings.has(r.id));
    state.selectedRecordings.clear();
    renderApp();
  }
  if (action === 'toggle-history-select') {
    event.stopPropagation();
    const sessionId = target.dataset.id;
    if (!state.selectedHistorySessions) {
      state.selectedHistorySessions = new Set();
    }
    if (state.selectedHistorySessions.has(sessionId)) {
      state.selectedHistorySessions.delete(sessionId);
    } else {
      state.selectedHistorySessions.add(sessionId);
    }
    renderApp();
  }
  if (action === 'toggle-history-item') {
    // Click anywhere on the history item to toggle selection
    // But don't toggle if clicking on checkbox, button, or detail link
    if (event.target.closest('input[type="checkbox"]') || 
        event.target.closest('button') || 
        event.target.closest('[data-action="view-history-in-panel"]') ||
        event.target.tagName === 'INPUT' ||
        event.target.tagName === 'BUTTON') {
      return; // Let other handlers deal with these
    }
    const sessionId = target.dataset.id;
    if (!state.selectedHistorySessions) {
      state.selectedHistorySessions = new Set();
    }
    if (state.selectedHistorySessions.has(sessionId)) {
      state.selectedHistorySessions.delete(sessionId);
    } else {
      state.selectedHistorySessions.add(sessionId);
    }
    renderApp();
  }
  if (action === 'delete-history') {
    event.stopPropagation();
    const sessionId = target.dataset.id;
    if (!window.confirm('确定要删除这条对话历史吗？')) return;
    try {
      await api.deleteSession(sessionId);
      state.historySessions = state.historySessions.filter(s => s.id !== sessionId);
      state.sessions = state.sessions.filter(s => s.id !== sessionId);
      if (state.selectedHistorySessions) {
        state.selectedHistorySessions.delete(sessionId);
      }
      if (state.historySessionId === sessionId) {
        state.historySessionId = null;
        state.conversation = [];
        state.conversationReadonly = false;
        state.currentSessionTitle = '';
      }
    } catch (err) {
      console.error('Delete history error:', err);
      state.historySessions = state.historySessions.filter(s => s.id !== sessionId);
      state.sessions = state.sessions.filter(s => s.id !== sessionId);
    }
    renderApp();
  }
  if (action === 'view-history-in-panel') {
    // Show history conversation directly in the right panel instead of modal
    const session = state.historySessions.find(s => s.id === target.dataset.id);
    if (!session) return;
    state.historySessionId = session.id;
    state.conversation = session.conversation || [];
    state.conversationReadonly = true;
    state.currentSessionId = null;
    state.userInput = '';
    state.currentSessionTitle = getSessionTitle(session);
    state.selectedHistoryDetailId = null; // Close modal if open
    renderApp();
  }
  if (action === 'delete-selected-history') {
    if (!state.selectedHistorySessions || state.selectedHistorySessions.size === 0) return;
    if (!window.confirm(`确定要删除选中的 ${state.selectedHistorySessions.size} 条对话历史吗？`)) return;
    const idsToDelete = Array.from(state.selectedHistorySessions);
    try {
      await Promise.all(idsToDelete.map(id => api.deleteSession(id)));
      state.historySessions = state.historySessions.filter(s => !idsToDelete.includes(s.id));
      state.sessions = state.sessions.filter(s => !idsToDelete.includes(s.id));
    } catch (err) {
      console.error('Delete history error:', err);
      state.historySessions = state.historySessions.filter(s => !idsToDelete.includes(s.id));
      state.sessions = state.sessions.filter(s => !idsToDelete.includes(s.id));
    }
    if (state.historySessionId && idsToDelete.includes(state.historySessionId)) {
      state.historySessionId = null;
      state.conversation = [];
      state.conversationReadonly = false;
      state.currentSessionTitle = '';
    }
    state.selectedHistorySessions.clear();
    renderApp();
  }
  if (action === 'clear-history-selection') {
    if (state.selectedHistorySessions) {
      state.selectedHistorySessions.clear();
    }
    renderApp();
  }
  if (action === 'toggle-prompt-select') {
    event.stopPropagation();
    const promptId = target.dataset.id;
    if (state.selectedPrompts.has(promptId)) {
      state.selectedPrompts.delete(promptId);
    } else {
      state.selectedPrompts.add(promptId);
    }
    renderApp();
  }
  if (action === 'toggle-prompt-item') {
    // Click anywhere on the prompt item to toggle selection
    // But don't toggle if clicking on checkbox or detail link
    if (event.target.closest('input[type="checkbox"]') || 
        event.target.closest('[data-action="open-prompt-detail"]') ||
        event.target.tagName === 'INPUT') {
      return; // Let other handlers deal with these
    }
    const promptId = target.dataset.id;
    if (state.selectedPrompts.has(promptId)) {
      state.selectedPrompts.delete(promptId);
    } else {
      state.selectedPrompts.add(promptId);
    }
    renderApp();
  }
  if (action === 'delete-selected-prompts') {
    if (state.selectedPrompts.size === 0) return;
    if (!window.confirm(`确定要删除选中的 ${state.selectedPrompts.size} 个Prompt吗？`)) return;
    const idsToDelete = Array.from(state.selectedPrompts);
    try {
      // Delete from backend
      await Promise.all(idsToDelete.map(id => api.deletePrompt(id)));
      // Refresh prompts from backend
      await refreshPrompts();
      state.selectedPrompts.clear();
    } catch (err) {
      // If backend fails, delete from local state
      console.error('Delete prompts error:', err);
      state.prompts = state.prompts.filter(p => !idsToDelete.includes(p.id));
      state.selectedPrompts.clear();
    }
    renderApp();
  }
  if (action === 'clear-prompt-selection') {
    state.selectedPrompts.clear();
    renderApp();
  }
  if (action === 'switch-prompt-view') {
    state.promptViewMode = target.dataset.mode;
    state.selectedPrompts.clear();
    renderApp();
  }
  if (action === 'archive-selected-prompts') {
    if (state.selectedPrompts.size === 0) return;
    if (!window.confirm(`确定要归档选中的 ${state.selectedPrompts.size} 个Prompt吗？`)) return;
    const idsToArchive = Array.from(state.selectedPrompts);
    try {
      await Promise.all(idsToArchive.map(id => api.archivePrompt(id)));
      // Optimistically update local state so UI reflects archived status
      state.prompts = state.prompts.map(p =>
        idsToArchive.includes(p.id) ? { ...p, archived: true, isCurrent: false } : p
      );
      await refreshPrompts();
      state.selectedPrompts.clear();
    } catch (err) {
      console.error('Archive prompts error:', err);
      window.alert('归档失败，请检查后端连接');
    }
    renderApp();
  }
  if (action === 'resize-panel') {
    // Handled by setupPanelResizer
  }
  if (action === 'open-history') {
    // Only open history if not clicking checkbox or delete button
    if (event.target.closest('input[type="checkbox"]') || event.target.closest('.delete-btn-small')) {
      return;
    }
    const session = state.historySessions.find(item => item.id === target.dataset.id);
    if (!session) return;
    state.historySessionId = session.id;
    state.conversation = session.conversation || [];
    state.conversationReadonly = true;
    state.currentSessionId = null;
    state.userInput = '';
    renderApp();
  }
  if (action === 'refresh-recordings') {
    try {
      const response = await api.refreshRecordings();
      state.recordings = response.recordings;
      // Clear selected recordings when refreshing to avoid ID mismatch
      state.selectedRecordings.clear();
    } catch (err) {
      state.recordings = mockRecordings;
      // Clear selected recordings when falling back to mock data
      state.selectedRecordings.clear();
    }
    renderApp();
  }
  if (action === 'start-conversation') {
    handleStartConversation();
  }
  if (action === 'send-message') {
    handleSendMessage();
  }
  if (action === 'open-feedback') {
    state.showFeedback = true;
    renderApp();
  }
  if (action === 'close-feedback') {
    state.showFeedback = false;
    renderApp();
  }
  if (action === 'open-prompt-detail') {
    state.selectedPromptDetailId = target.dataset.id;
    state.isEditing = false;
    state.editingPromptText = '';
    try {
      state.sessions = await api.getSessions(target.dataset.id);
    } catch (err) {
      state.sessions = mockSessions;
    }
    renderApp();
  }
  if (action === 'close-prompt-detail') {
    state.selectedPromptDetailId = null;
    renderApp();
  }
  if (action === 'start-edit') {
    const prompt = state.prompts.find(p => p.id === state.selectedPromptDetailId);
    state.isEditing = true;
    state.editingPromptText = prompt?.text || '';
    renderApp();
  }
  if (action === 'cancel-edit') {
    state.isEditing = false;
    renderApp();
  }
  if (action === 'save-prompt-text') {
    const prompt = state.prompts.find(p => p.id === state.selectedPromptDetailId);
    if (prompt) {
      prompt.text = state.editingPromptText;
    }
    try {
      await api.updatePrompt(state.selectedPromptDetailId, { text: state.editingPromptText });
      await refreshPrompts();
    } catch (err) {
      // fallback to local edit only
    }
    state.isEditing = false;
    renderApp();
  }
  if (action === 'create-version-from-edit') {
    const basePrompt = state.prompts.find(p => p.id === state.selectedPromptDetailId);
    const version = window.prompt('新版本号', basePrompt ? basePrompt.version : 'v1.1');
    if (!version) return;
    const name = window.prompt('新版本名称', basePrompt ? basePrompt.name : '项目问题挖掘器');
    if (!name) return;
    try {
      await api.createPrompt({ version, name, text: state.editingPromptText });
      await refreshPrompts();
      state.isEditing = false;
      state.selectedPromptDetailId = null;
      renderApp();
    } catch (err) {
      window.alert('创建新版本失败，请检查后端连接与AI_BUILDER配置');
    }
  }
  if (action === 'create-prompt') {
    const version = window.prompt('版本号', 'v1.2');
    if (!version) return;
    const name = window.prompt('名称', '项目问题挖掘器 - 新版本');
    if (!name) return;
    const text = window.prompt('Prompt文本', '请基于录音提出3个问题');
    if (!text) return;
    try {
      await api.createPrompt({ version, name, text });
      await refreshPrompts();
      renderApp();
    } catch (err) {
      window.alert('创建Prompt失败（后端未连接）');
    }
  }
  if (action === 'toggle-session') {
    event.preventDefault();
    event.stopPropagation();
    const sessionId = target.dataset.id;
    if (!sessionId) return;
    // Toggle the expanded state
    state.expandedSessionId = state.expandedSessionId === sessionId ? null : sessionId;
    renderApp();
    // Scroll to the expanded session after rendering
    if (state.expandedSessionId === sessionId) {
      setTimeout(() => {
        const card = target.closest('.session-card');
        if (card) {
          const sessionList = card.closest('.session-list');
          if (sessionList) {
            const cardRect = card.getBoundingClientRect();
            const listRect = sessionList.getBoundingClientRect();
            const footer = card.querySelector('.session-footer');
            const footerRect = footer ? footer.getBoundingClientRect() : null;
            
            // Calculate if we need to scroll
            const cardTop = cardRect.top - listRect.top + sessionList.scrollTop;
            const cardBottom = cardRect.bottom - listRect.top + sessionList.scrollTop;
            const visibleTop = sessionList.scrollTop;
            const visibleBottom = sessionList.scrollTop + listRect.height;
            
            // If card is not fully visible, scroll to show it
            if (cardTop < visibleTop) {
              sessionList.scrollTo({ top: cardTop - 20, behavior: 'smooth' });
            } else if (cardBottom > visibleBottom) {
              // Ensure footer is visible with extra padding
              if (footerRect && footerRect.bottom > listRect.bottom) {
                const scrollAmount = footerRect.bottom - listRect.bottom + 40;
                sessionList.scrollTo({ top: sessionList.scrollTop + scrollAmount, behavior: 'smooth' });
              } else {
                // Scroll to show the bottom of the card
                const scrollAmount = cardBottom - visibleBottom + 40;
                sessionList.scrollTo({ top: sessionList.scrollTop + scrollAmount, behavior: 'smooth' });
              }
            }
          } else {
            // Fallback to scrollIntoView
            card.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }
      }, 150);
    }
  }
  if (action === 'retest-session') {
    try {
      const response = await api.retestSession(target.dataset.id, state.selectedPromptDetailId);
      state.currentSessionId = response.session_id;
      state.conversation = [response.message];
      state.conversationReadonly = false;
      if (state.selectedPromptDetailId) {
        try {
          state.sessions = await api.getSessions(state.selectedPromptDetailId);
        } catch (err) {
          state.sessions = mockSessions;
        }
      }
      await refreshHistorySessions();
      renderApp();
    } catch (err) {
      window.alert('重新测试失败，请检查后端连接与AI_BUILDER配置');
    }
  }
  if (action === 'continue-session') {
    const session = findSessionById(target.dataset.id);
    if (!session) return;
    const prompt = state.prompts.find(item => item.id === session.promptId) ||
      state.prompts.find(item => item.version === session.promptVersion);
    if (prompt) {
      state.currentPromptId = prompt.id;
    }
    state.currentTab = 'conversation';
    state.leftPanelMode = 'history';
    state.historySessionId = session.id;
    state.currentSessionId = session.id;
    state.conversation = session.conversation || [];
    state.conversationReadonly = false;
    state.promptLocked = true;
    state.userInput = '';
    state.currentSessionTitle = getSessionTitle(session);
    renderApp();
  }
  if (action === 'overall-rating') {
    const scoreTarget = event.target.closest('[data-score]');
    const score = Number(scoreTarget?.dataset.score || 0);
    if (score) {
      state.feedback.overallRating = score;
      renderApp();
    }
  }
  if (action === 'question-rating') {
    const index = Number(target.dataset.index || 0);
    const scoreTarget = event.target.closest('[data-score]');
    const score = Number(scoreTarget?.dataset.score || 0);
    if (score) {
      state.feedback.questionFeedback[index] = state.feedback.questionFeedback[index] || {};
      state.feedback.questionFeedback[index].score = score;
      renderApp();
    }
  }
  if (action === 'toggle-tag') {
    event.preventDefault();
    event.stopPropagation();
    const index = Number(target.dataset.index || 0);
    const tag = target.dataset.tag;
    if (!tag || isNaN(index)) return;
    const entry = state.feedback.questionFeedback[index] || { tags: [] };
    if (!entry.tags) entry.tags = [];
    if (entry.tags.includes(tag)) {
      entry.tags = entry.tags.filter(t => t !== tag);
    } else {
      entry.tags.push(tag);
    }
    state.feedback.questionFeedback[index] = entry;
    // Cancel any active custom tag input
    state.addingCustomTag = { index: null, value: '' };
    renderApp();
  }
  if (action === 'start-add-custom-tag') {
    event.preventDefault();
    event.stopPropagation();
    const index = Number(target.dataset.index || 0);
    state.addingCustomTag = { index, value: '' };
    renderApp();
    // Focus the input after rendering
    setTimeout(() => {
      const input = document.querySelector(`input[data-action="custom-tag-input"][data-index="${index}"]`);
      if (input) input.focus();
    }, 0);
  }
  if (action === 'cancel-add-custom-tag') {
    event.preventDefault();
    event.stopPropagation();
    state.addingCustomTag = { index: null, value: '' };
    renderApp();
  }
  if (action === 'submit-custom-tag') {
    event.preventDefault();
    event.stopPropagation();
    const index = Number(target.dataset.index || 0);
    const input = document.querySelector(`input[data-action="custom-tag-input"][data-index="${index}"]`);
    const tagValue = input ? input.value.trim() : '';
    if (tagValue && !state.customTags.includes(tagValue)) {
      state.customTags.push(tagValue);
    }
    if (tagValue) {
      const entry = state.feedback.questionFeedback[index] || { tags: [] };
      if (!entry.tags) entry.tags = [];
      if (!entry.tags.includes(tagValue)) {
        entry.tags.push(tagValue);
      }
      state.feedback.questionFeedback[index] = entry;
    }
    state.addingCustomTag = { index: null, value: '' };
    renderApp();
  }
  if (action === 'set-action') {
    state.feedback.actionPlanned = target.dataset.value;
    renderApp();
  }
  if (action === 'submit-feedback') {
    submitFeedback();
  }
});

document.body.addEventListener('input', event => {
  const target = event.target;
  if (target.dataset.action === 'input-message') {
    state.userInput = target.value;
    adjustInputHeight();
  }
  if (target.dataset.action === 'edit-prompt-text') {
    state.editingPromptText = target.value;
  }
  if (target.dataset.action === 'question-text') {
    const index = Number(target.dataset.index || 0);
    state.feedback.questionFeedback[index] = state.feedback.questionFeedback[index] || {};
    state.feedback.questionFeedback[index].text = target.value;
  }
  if (target.dataset.action === 'action-description') {
    state.feedback.actionDescription = target.value;
  }
  if (target.dataset.action === 'custom-tag-input') {
    const index = Number(target.dataset.index || 0);
    state.addingCustomTag = { index, value: target.value };
  }
});

document.body.addEventListener('change', async event => {
  const target = event.target;
  if (target.dataset.action === 'change-prompt') {
    if (state.currentSessionId && state.promptLocked) {
      window.alert('已开始对话，无法切换Prompt');
      renderApp();
      return;
    }
    state.currentPromptId = target.value;
    try {
      state.sessions = await api.getSessions(state.currentPromptId);
    } catch (err) {
      state.sessions = mockSessions;
    }
    renderApp();
  }
});

document.body.addEventListener('keydown', event => {
  if (event.target.dataset.action === 'input-message' && event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    handleSendMessage();
  }
  if (event.target.dataset.action === 'custom-tag-input' && event.key === 'Enter') {
    event.preventDefault();
    const index = Number(event.target.dataset.index || 0);
    const tagValue = event.target.value.trim();
    if (tagValue && !state.customTags.includes(tagValue)) {
      state.customTags.push(tagValue);
    }
    if (tagValue) {
      const entry = state.feedback.questionFeedback[index] || { tags: [] };
      if (!entry.tags) entry.tags = [];
      if (!entry.tags.includes(tagValue)) {
        entry.tags.push(tagValue);
      }
      state.feedback.questionFeedback[index] = entry;
    }
    state.addingCustomTag = { index: null, value: '' };
    renderApp();
  }
  if (event.target.dataset.action === 'custom-tag-input' && event.key === 'Escape') {
    event.preventDefault();
    state.addingCustomTag = { index: null, value: '' };
    renderApp();
  }
});

loadInitialData();
