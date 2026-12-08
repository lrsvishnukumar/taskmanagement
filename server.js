const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { WebSocketServer } = require('ws');
const { readDb, writeDb } = require('./db');
const { authenticateToken, verifyWsToken, JWT_SECRET } = require('./middleware/auth');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Track connected WebSocket clients by userId
const userSockets = new Map();

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const token = url.searchParams.get('token');
  const user = verifyWsToken(token);

  if (!user) {
    ws.close(4001, 'Unauthorized');
    return;
  }

  if (!userSockets.has(user.id)) {
    userSockets.set(user.id, new Set());
  }
  userSockets.get(user.id).add(ws);

  ws.on('close', () => {
    const sockets = userSockets.get(user.id);
    if (sockets) {
      sockets.delete(ws);
      if (sockets.size === 0) userSockets.delete(user.id);
    }
  });
});

function broadcastToUser(userId, event, payload) {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  const message = JSON.stringify({ event, payload });
  for (const client of sockets) {
    if (client.readyState === 1) {
      client.send(message);
    }
  }
}

// --- Auth Routes ---

app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const db = readDb();
  const normalizedEmail = email.trim().toLowerCase();
  if (db.users.some((u) => u.email === normalizedEmail)) {
    return res.status(409).json({ error: 'Email already registered' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const newUser = {
    id: crypto.randomUUID(),
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
    createdAt: new Date().toISOString(),
  };

  db.users.push(newUser);
  writeDb(db);

  const token = jwt.sign({ id: newUser.id, email: newUser.email, name: newUser.name }, JWT_SECRET, {
    expiresIn: '7d',
  });

  res.status(201).json({
    token,
    user: { id: newUser.id, name: newUser.name, email: newUser.email },
  });
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const db = readDb();
  const user = db.users.find((u) => u.email === email.trim().toLowerCase());
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, {
    expiresIn: '7d',
  });

  res.json({
    token,
    user: { id: user.id, name: user.name, email: user.email },
  });
});

app.get('/api/auth/me', authenticateToken, (req, res) => {
  res.json({ user: req.user });
});

// --- Task CRUD Routes (Protected) ---

app.get('/api/tasks', authenticateToken, (req, res) => {
  const db = readDb();
  const tasks = db.tasks
    .filter((t) => t.userId === req.user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(tasks);
});

app.post('/api/tasks', authenticateToken, (req, res) => {
  const { title, description = '', priority = 'medium', status = 'todo' } = req.body;
  if (!title || !title.trim()) {
    return res.status(400).json({ error: 'Task title is required' });
  }

  const db = readDb();
  const now = new Date().toISOString();
  const task = {
    id: crypto.randomUUID(),
    userId: req.user.id,
    title: title.trim(),
    description: description.trim(),
    status,
    priority,
    createdAt: now,
    updatedAt: now,
  };

  db.tasks.push(task);
  writeDb(db);
  broadcastToUser(req.user.id, 'task:created', task);
  res.status(201).json(task);
});

app.put('/api/tasks/:id', authenticateToken, (req, res) => {
  const db = readDb();
  const index = db.tasks.findIndex((t) => t.id === req.params.id && t.userId === req.user.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Task not found' });
  }

  const existing = db.tasks[index];
  const { title, description, status, priority } = req.body;
  const updated = {
    ...existing,
    title: title !== undefined ? title.trim() : existing.title,
    description: description !== undefined ? description.trim() : existing.description,
    status: status !== undefined ? status : existing.status,
    priority: priority !== undefined ? priority : existing.priority,
    updatedAt: new Date().toISOString(),
  };

  if (!updated.title) {
    return res.status(400).json({ error: 'Task title cannot be empty' });
  }

  db.tasks[index] = updated;
  writeDb(db);
  broadcastToUser(req.user.id, 'task:updated', updated);
  res.json(updated);
});

app.delete('/api/tasks/:id', authenticateToken, (req, res) => {
  const db = readDb();
  const index = db.tasks.findIndex((t) => t.id === req.params.id && t.userId === req.user.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Task not found' });
  }

  const [deleted] = db.tasks.splice(index, 1);
  writeDb(db);
  broadcastToUser(req.user.id, 'task:deleted', { id: deleted.id });
  res.json({ message: 'Task deleted', id: deleted.id });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`TaskFlow server running at http://localhost:${PORT}`);
});
