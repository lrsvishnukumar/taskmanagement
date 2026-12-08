const state = {
  token: localStorage.getItem('token'),
  user: null,
  tasks: [],
  filter: 'all',
  authMode: 'login',
  ws: null,
};

// DOM Elements
const authView = document.getElementById('auth-view');
const dashboardView = document.getElementById('dashboard-view');
const userBar = document.getElementById('user-bar');
const userNameEl = document.getElementById('user-name');
const wsStatusEl = document.getElementById('ws-status');

const tabLogin = document.getElementById('tab-login');
const tabRegister = document.getElementById('tab-register');
const nameField = document.getElementById('name-field');
const authForm = document.getElementById('auth-form');
const authSubmit = document.getElementById('auth-submit');
const authError = document.getElementById('auth-error');

const taskForm = document.getElementById('task-form');
const formHeading = document.getElementById('form-heading');
const taskIdInput = document.getElementById('task-id');
const taskTitleInput = document.getElementById('task-title');
const taskDescInput = document.getElementById('task-desc');
const taskStatusInput = document.getElementById('task-status');
const taskPriorityInput = document.getElementById('task-priority');
const saveTaskBtn = document.getElementById('save-task-btn');
const cancelEditBtn = document.getElementById('cancel-edit-btn');
const taskListEl = document.getElementById('task-list');

// API helper
async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) {
    headers['Authorization'] = `Bearer ${state.token}`;
  }
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

// Auth UI
function setAuthMode(mode) {
  state.authMode = mode;
  tabLogin.classList.toggle('active', mode === 'login');
  tabRegister.classList.toggle('active', mode === 'register');
  nameField.classList.toggle('hidden', mode === 'login');
  authSubmit.textContent = mode === 'login' ? 'Login' : 'Create Account';
  authError.classList.add('hidden');
}

tabLogin.addEventListener('click', () => setAuthMode('login'));
tabRegister.addEventListener('click', () => setAuthMode('register'));

authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  authError.classList.add('hidden');

  const email = document.getElementById('auth-email').value;
  const password = document.getElementById('auth-password').value;
  const name = document.getElementById('auth-name').value;

  try {
    const endpoint = state.authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
    const body = state.authMode === 'login' ? { email, password } : { name, email, password };
    const data = await api(endpoint, { method: 'POST', body: JSON.stringify(body) });

    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('token', data.token);
    enterDashboard();
  } catch (err) {
    authError.textContent = err.message;
    authError.classList.remove('hidden');
  }
});

document.getElementById('logout-btn').addEventListener('click', () => {
  localStorage.removeItem('token');
  state.token = null;
  state.user = null;
  state.tasks = [];
  if (state.ws) state.ws.close();
  authView.classList.remove('hidden');
  dashboardView.classList.add('hidden');
  userBar.classList.add('hidden');
});

// WebSocket for real-time updates
function connectWebSocket() {
  if (!state.token) return;
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${protocol}//${location.host}?token=${encodeURIComponent(state.token)}`);
  state.ws = ws;

  ws.onopen = () => {
    wsStatusEl.textContent = 'Live';
    wsStatusEl.classList.add('online');
  };

  ws.onclose = () => {
    wsStatusEl.textContent = 'Offline';
    wsStatusEl.classList.remove('online');
  };

  ws.onmessage = (event) => {
    const { event: type, payload } = JSON.parse(event.data);
    if (type === 'task:created') {
      if (!state.tasks.some((t) => t.id === payload.id)) {
        state.tasks.unshift(payload);
        renderTasks();
      }
    } else if (type === 'task:updated') {
      state.tasks = state.tasks.map((t) => (t.id === payload.id ? payload : t));
      renderTasks();
    } else if (type === 'task:deleted') {
      state.tasks = state.tasks.filter((t) => t.id !== payload.id);
      renderTasks();
    }
  };
}

// Dashboard & Tasks
async function enterDashboard() {
  authView.classList.add('hidden');
  dashboardView.classList.remove('hidden');
  userBar.classList.remove('hidden');
  userNameEl.textContent = state.user.name;

  await loadTasks();
  connectWebSocket();
}

async function loadTasks() {
  state.tasks = await api('/api/tasks');
  renderTasks();
}

function resetTaskForm() {
  taskIdInput.value = '';
  taskForm.reset();
  taskPriorityInput.value = 'medium';
  taskStatusInput.value = 'todo';
  formHeading.textContent = 'New Task';
  saveTaskBtn.textContent = 'Add Task';
  cancelEditBtn.classList.add('hidden');
}

cancelEditBtn.addEventListener('click', resetTaskForm);

taskForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = taskIdInput.value;
  const payload = {
    title: taskTitleInput.value,
    description: taskDescInput.value,
    status: taskStatusInput.value,
    priority: taskPriorityInput.value,
  };

  if (id) {
    const updated = await api(`/api/tasks/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
    state.tasks = state.tasks.map((t) => (t.id === updated.id ? updated : t));
  } else {
    const created = await api('/api/tasks', { method: 'POST', body: JSON.stringify(payload) });
    if (!state.tasks.some((t) => t.id === created.id)) {
      state.tasks.unshift(created);
    }
  }

  resetTaskForm();
  renderTasks();
});

document.querySelectorAll('.pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('.pill').forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    state.filter = pill.dataset.filter;
    renderTasks();
  });
});

function renderTasks() {
  const filtered =
    state.filter === 'all' ? state.tasks : state.tasks.filter((t) => t.status === state.filter);

  if (filtered.length === 0) {
    taskListEl.innerHTML = `<div class="empty-state">No tasks found. Create one above!</div>`;
    return;
  }

  taskListEl.innerHTML = '';
  for (const task of filtered) {
    const card = document.createElement('div');
    card.className = `task-card ${task.status === 'done' ? 'done' : ''}`;

    const statusLabel = task.status.replace('_', ' ');
    card.innerHTML = `
      <div class="task-main">
        <div class="task-title"></div>
        <div class="task-desc"></div>
        <div class="task-meta">
          <span class="badge badge-status-${task.status}">${statusLabel}</span>
          <span class="badge badge-priority-${task.priority}">${task.priority}</span>
        </div>
      </div>
      <div class="task-actions">
        <button class="btn btn-ghost btn-edit">Edit</button>
        <button class="btn btn-danger btn-delete">Delete</button>
      </div>
    `;

    card.querySelector('.task-title').textContent = task.title;
    const descEl = card.querySelector('.task-desc');
    if (task.description) {
      descEl.textContent = task.description;
    } else {
      descEl.remove();
    }

    card.querySelector('.btn-edit').addEventListener('click', () => {
      taskIdInput.value = task.id;
      taskTitleInput.value = task.title;
      taskDescInput.value = task.description || '';
      taskStatusInput.value = task.status;
      taskPriorityInput.value = task.priority;
      formHeading.textContent = 'Edit Task';
      saveTaskBtn.textContent = 'Save Changes';
      cancelEditBtn.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    card.querySelector('.btn-delete').addEventListener('click', async () => {
      await api(`/api/tasks/${task.id}`, { method: 'DELETE' });
      state.tasks = state.tasks.filter((t) => t.id !== task.id);
      renderTasks();
    });

    taskListEl.appendChild(card);
  }
}

// Initialize session on load
(async function init() {
  if (!state.token) return;
  try {
    const data = await api('/api/auth/me');
    state.user = data.user;
    enterDashboard();
  } catch {
    localStorage.removeItem('token');
    state.token = null;
  }
})();
