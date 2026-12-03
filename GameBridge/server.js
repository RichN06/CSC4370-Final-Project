const express = require('express');
const session = require('express-session');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');
const path = require('path');

const app = express();
const PORT = 3000;

// Database Setup
const db = new sqlite3.Database('./database.sqlite', (err) => {
  if (err) console.error('Database connection error:', err.message);
  else console.log('Connected to SQLite database.');
});

// Initialize Tables & Seed Data
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      engine TEXT NOT NULL,
      department TEXT NOT NULL,
      level TEXT NOT NULL,
      url TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_by TEXT NOT NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS roadmap_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      task_text TEXT NOT NULL,
      completed INTEGER DEFAULT 0,
      FOREIGN KEY(user_id) REFERENCES users(id)
    )
  `);

  // Seed default resources if table is empty
  db.get('SELECT COUNT(*) AS count FROM resources', (err, row) => {
    if (row && row.count === 0) {
      const stmt = db.prepare(`
        INSERT INTO resources (title, engine, department, level, url, summary, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      stmt.run(
        'Unity New Input System Quickstart',
        'Unity',
        'Programming',
        'Beginner',
        'https://docs.unity3d.com/Packages/com.unity.inputsystem@1.7/manual/QuickStartGuide.html',
        'Official documentation for decoupling player input actions from movement and combat scripts.',
        'System Admin'
      );
      stmt.run(
        'Godot 4 GDScript Fundamentals',
        'Godot',
        'Programming',
        'Beginner',
        'https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/gdscript_basics.html',
        'Learn node architecture, signals, and scripting syntax in Godot 4.',
        'System Admin'
      );
      stmt.run(
        'Unreal Engine 5 Lumen & Lighting Guide',
        'Unreal',
        '3D Art & VFX',
        'Intermediate',
        'https://dev.epicgames.com/documentation/en-us/unreal-engine/lumen-global-illumination-and-reflections-in-unreal-engine',
        'Dynamic global illumination and reflection setup for realistic 3D environments.',
        'System Admin'
      );
      stmt.run(
        'Finite State Machines for Game AI',
        'Engine Agnostic',
        'Game Design',
        'Advanced',
        'https://gameprogrammingpatterns.com/state.html',
        'Architectural pattern for structuring Patrol, Chase, Attack, and Flee enemy AI states cleanly.',
        'System Admin'
      );
      stmt.finalize();
    }
  });
});

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Session Config: No maxAge/expires makes it a browser-session cookie (logs out when browser closes)
app.use(
  session({
    secret: 'game-bridge-super-secret-key-2026',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax'
    }
  })
);

// Auth Guard Middleware for HTML Pages
function requirePageAuth(req, res, next) {
  if (!req.session.user) {
    return res.redirect('/login?error=unauthorized');
  }
  next();
}

// Auth Guard Middleware for API CRUD Routes
function requireApiAuth(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Unauthorized. You must be logged in to perform this action.' });
  }
  next();
}

// ==========================================
// 6 HTML PAGE ROUTES (3 Public, 3 Protected)
// ==========================================

// Page 1: Home (Public)
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'index.html'));
});

// Page 2: Curated Resource Index & Smart Search (Public - Read Only)
app.get('/resources', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'index-guide.html'));
});

// Page 3: Login / Register (Public)
app.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/dashboard');
  res.sendFile(path.join(__dirname, 'views', 'auth.html'));
});

// Page 4: Personal Interactive Roadmap (Protected)
app.get('/dashboard', requirePageAuth, (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'dashboard.html'));
});

// Page 5: Manage Resources - Create & Delete (Protected)
app.get('/manage', requirePageAuth, (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'manage.html'));
});

// Page 6: Edit Resource - Update (Protected)
app.get('/edit/:id', requirePageAuth, (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'edit.html'));
});

// ==========================================
// AUTHENTICATION API ROUTES
// ==========================================

app.get('/api/session', (req, res) => {
  if (req.session.user) {
    res.json({ loggedIn: true, user: req.session.user });
  } else {
    res.json({ loggedIn: false });
  }
});

app.post('/api/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password || username.trim().length < 2) {
    return res.status(400).json({ error: 'Username (min 2 chars) and password are required.' });
  }

  try {
    const hash = await bcrypt.hash(password, 10);
    db.run(
      'INSERT INTO users (username, password_hash) VALUES (?, ?)',
      [username.trim(), hash],
      function (err) {
        if (err) {
          return res.status(400).json({ error: 'Username already taken.' });
        }
        const userId = this.lastID;
        // Seed default roadmap milestones for new user
        const taskStmt = db.prepare('INSERT INTO roadmap_tasks (user_id, task_text, completed) VALUES (?, ?, ?)');
        taskStmt.run(userId, 'Choose a primary game engine (Unity, Unreal, or Godot)', 0);
        taskStmt.run(userId, 'Build a basic playable movement prototype (grayboxing)', 0);
        taskStmt.run(userId, 'Implement core game loop & UI feedback', 0);
        taskStmt.finalize();

        req.session.user = { id: userId, username: username.trim() };
        res.json({ success: true, user: req.session.user });
      }
    );
  } catch (err) {
    res.status(500).json({ error: 'Server error during registration.' });
  }
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  db.get('SELECT * FROM users WHERE username = ?', [username], async (err, user) => {
    if (err || !user) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    req.session.user = { id: user.id, username: user.username };
    res.json({ success: true, user: req.session.user });
  });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ success: true });
  });
});

// ==========================================
// CRUD API ROUTES FOR RESOURCES
// ==========================================

// READ ALL (Public - allows browsing & searching)
app.get('/api/resources', (req, res) => {
  db.all('SELECT * FROM resources ORDER BY id DESC', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// READ SINGLE (Protected - used for loading Edit page)
app.get('/api/resources/:id', requireApiAuth, (req, res) => {
  db.get('SELECT * FROM resources WHERE id = ?', [req.params.id], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Resource not found.' });
    res.json(row);
  });
});

// CREATE (Protected - Logged in users only)
app.post('/api/resources', requireApiAuth, (req, res) => {
  const { title, engine, department, level, url, summary } = req.body;
  if (!title || !engine || !department || !level || !url || !summary) {
    return res.status(400).json({ error: 'All fields are required.' });
  }

  db.run(
    `INSERT INTO resources (title, engine, department, level, url, summary, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [title, engine, department, level, url, summary, req.session.user.username],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, message: 'Resource created successfully!' });
    }
  );
});

// UPDATE (Protected - Logged in users only)
app.put('/api/resources/:id', requireApiAuth, (req, res) => {
  const { title, engine, department, level, url, summary } = req.body;
  if (!title || !engine || !department || !level || !url || !summary) {
    return res.status(400).json({ error: 'All fields are required.' });
  }

  db.run(
    `UPDATE resources 
     SET title = ?, engine = ?, department = ?, level = ?, url = ?, summary = ?
     WHERE id = ?`,
    [title, engine, department, level, url, summary, req.params.id],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) return res.status(404).json({ error: 'Resource not found.' });
      res.json({ message: 'Resource updated successfully!' });
    }
  );
});

// DELETE (Protected - Logged in users only)
app.delete('/api/resources/:id', requireApiAuth, (req, res) => {
  db.run('DELETE FROM resources WHERE id = ?', [req.params.id], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Resource not found.' });
    res.json({ message: 'Resource deleted successfully!' });
  });
});

// ==========================================
// ROADMAP CHECKLIST ROUTES (Protected)
// ==========================================

app.get('/api/roadmap', requireApiAuth, (req, res) => {
  db.all('SELECT * FROM roadmap_tasks WHERE user_id = ?', [req.session.user.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/roadmap', requireApiAuth, (req, res) => {
  const { task_text } = req.body;
  if (!task_text) return res.status(400).json({ error: 'Task text required.' });
  db.run(
    'INSERT INTO roadmap_tasks (user_id, task_text, completed) VALUES (?, ?, 0)',
    [req.session.user.id, task_text],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID });
    }
  );
});

app.put('/api/roadmap/:id', requireApiAuth, (req, res) => {
  const { completed } = req.body;
  db.run(
    'UPDATE roadmap_tasks SET completed = ? WHERE id = ? AND user_id = ?',
    [completed ? 1 : 0, req.params.id, req.session.user.id],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    }
  );
});

app.listen(PORT, () => {
  console.log(`Game Bridge running at http://localhost:${PORT}`);
});