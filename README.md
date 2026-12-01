# CollabSpace — Real-Time Collaborative Workspace

> **Project 19 of 20 MERN Projects** | Hitbullseye | Advanced Level

A Google Docs + Whiteboard inspired collaboration suite where multiple users edit rich-text documents and a shared canvas simultaneously, powered by **CRDTs (Yjs)** for conflict-free merging.

---

## 🚀 Features (50% Milestone)

### ✅ Backend (Express + MongoDB)
- **JWT Authentication** — Register, Login, `/me` endpoint
- **Document CRUD** — Create, Read, Update, Delete documents with permissions
- **Snapshot / Version History** — Save named snapshots of Yjs document state
- **Workspace Management** — Create and organise workspaces with folders
- **Comments API** — Inline comments with threads, @mentions, resolve/unresolve
- **Yjs WebSocket Sync Server** — Real-time CRDT sync on port 4001 with JWT auth
- **MongoDB Persistence** — DocUpdate model stores incremental Yjs updates
- **CORS + Morgan + Express-Validator** middleware

### ✅ Frontend (React + Vite + TypeScript)
- **Auth pages** — Login & Register with premium dark UI
- **Dashboard** — Dynamic document list from REST API, grid/list view, search, filter
- **Rich Text Editor** — TipTap with headings, bold/italic/underline, lists, code blocks, links, images
- **Real-time Collaboration** — Yjs + y-websocket for simultaneous multi-user editing
- **Remote Cursors** — Collaboration-cursor extension shows colored cursors of other users
- **Presence Avatars** — Live list of users currently in the document
- **Offline Support** — y-indexeddb persists edits locally, syncs on reconnect
- **Whiteboard** — HTML5 Canvas collaborative drawing with pen, shapes, colors
- **Zustand State** — Auth and document stores with localStorage persistence
- **Share Links** — Generate shareable tokens via REST API

---

## 📁 Project Structure

```
Backend Project/
├── server/                  # Node.js + Express REST API + Yjs WS server
│   ├── src/
│   │   ├── models/          # User, Document, DocUpdate, Snapshot, Comment, Workspace
│   │   ├── routes/          # auth, documents, workspaces, comments
│   │   ├── middleware/       # JWT auth, error handler
│   │   └── ws/              # Yjs WebSocket sync server
│   ├── .env                 # Local environment variables
│   └── package.json
├── client/                  # React 18 + Vite + TypeScript
│   ├── src/
│   │   ├── api/             # Axios client + typed API functions
│   │   ├── components/      # Sidebar, EditorToolbar, PresenceBar
│   │   ├── pages/           # Login, Register, Dashboard, Document, Whiteboard
│   │   └── store/           # Zustand (authStore, documentStore)
│   └── package.json
└── README.md
```

---

## 🛠 Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + TypeScript |
| Styling | Tailwind CSS v4 + Custom CSS Design System |
| Rich Text | TipTap v2 (ProseMirror) |
| Real-time | Yjs CRDTs + y-websocket + y-indexeddb |
| State | Zustand (with persistence) |
| HTTP Client | Axios |
| Backend | Node.js + Express + TypeScript |
| Database | MongoDB + Mongoose |
| WebSocket | ws + y-websocket sync server |
| Auth | JWT (jsonwebtoken + bcryptjs) |

---

## ⚙️ Setup & Run

### Prerequisites
- Node.js 18+
- MongoDB (local or Atlas)
- Redis (optional, for multi-instance scaling)

### 1. Start the Backend

```bash
cd server
cp .env.example .env
# Edit .env with your MongoDB URI
npm install
npm run dev
```

Server runs on:
- REST API: `http://localhost:4000`
- Yjs WS: `ws://localhost:4001`

### 2. Start the Frontend

```bash
cd client
npm install
npm run dev
```

Frontend runs on `http://localhost:5173`

---

## 🔑 Key API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Login + get JWT |
| GET | `/api/auth/me` | Get current user |
| GET | `/api/documents` | List all documents |
| POST | `/api/documents` | Create document |
| GET | `/api/documents/:id` | Get document |
| PATCH | `/api/documents/:id` | Update document |
| DELETE | `/api/documents/:id` | Delete document |
| POST | `/api/documents/:id/share` | Generate share link |
| GET | `/api/documents/:id/snapshots` | Get version history |
| POST | `/api/documents/:id/snapshots` | Save snapshot |
| GET | `/api/workspaces` | List workspaces |
| POST | `/api/workspaces` | Create workspace |
| WS | `ws://localhost:4001/collab/:docId?token=<jwt>` | Yjs sync |

---

## 🔌 CRDT Architecture

```
Client A ──┐
           ├── Yjs Doc ──> y-websocket ──> WS Server (port 4001) ──> MongoDB (DocUpdate)
Client B ──┘                                      │
                                            Redis pub/sub (scale)
                                                  │
                                            Other WS instances
```

- **Yjs** handles conflict-free merging of concurrent edits
- **y-indexeddb** persists offline edits in browser
- **Awareness protocol** handles cursor/presence (transient, never persisted)
- **DocUpdate model** stores incremental binary updates

---

## 📚 CRDT Learning Objectives Covered

- ✅ Yjs document model and why CRDTs avoid lost-update problems
- ✅ y-websocket provider architecture and JWT auth during upgrade
- ✅ Awareness protocol for cursors (kept separate from document state)
- ✅ Incremental update persistence (DocUpdate model)
- ✅ Snapshot compaction for version history
- ✅ Offline-first with IndexedDB and automatic reconciliation

---

## 🎓 Placement Interview Answers

**Q: What problem do CRDTs solve that last-write-wins cannot?**
> Last-write-wins discards one user's changes when two people edit simultaneously. CRDTs (specifically Yjs) use a total order on operations so concurrent inserts are merged deterministically — no data is ever lost.

**Q: Why is awareness data kept out of the persisted document state?**
> Awareness data (cursors, selections, user presence) is transient and changes every few milliseconds. Persisting it would bloat the update log with meaningless data. It's broadcast via a separate channel and discarded when a client disconnects.
