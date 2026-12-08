# TaskFlow

A simple full-stack Task Management web application built with Node.js, Express, WebSockets, and vanilla HTML/CSS/JS.

## Features

- **User Authentication & Authorization**: Register and log in with `bcryptjs` password hashing and JWT (`Authorization: Bearer <token>`). Users can only view and manage their own tasks.
- **Task CRUD**: Create, read, update, and delete tasks with title, description, status (`todo`, `in_progress`, `done`), and priority (`low`, `medium`, `high`).
- **Real-Time Updates**: WebSocket (`ws`) server broadcasts task changes (`task:created`, `task:updated`, `task:deleted`) across all active sessions for the logged-in user.
- **Responsive Design**: Mobile-friendly layout with fluid grids and breakpoints for smaller screens.

## Project Structure

```
├── server.js            # Express REST API + WebSocket server
├── db.js                # JSON file persistence (data/db.json)
├── middleware/auth.js   # JWT verification middleware
├── public/
│   ├── index.html       # App shell (auth + dashboard)
│   ├── styles.css       # Responsive styling
│   └── app.js           # Frontend logic & WebSocket client
└── package.json
```

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the server:
   ```bash
   npm start
   ```
3. Open `http://localhost:3000` in your browser.
