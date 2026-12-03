async function initAuthHeader() {
  const navContainer = document.getElementById('main-nav');
  if (!navContainer) return;

  try {
    const res = await fetch('/api/session');
    const data = await res.json();

    if (data.loggedIn) {
      navContainer.innerHTML = `
        <li><a href="/">Home</a></li>
        <li><a href="/resources">Resource Index</a></li>
        <li><a href="/dashboard">My Roadmap</a></li>
        <li><a href="/manage">Manage Resources (CRUD)</a></li>
        <li><span class="user-badge">Logged in as: ${escapeHtml(data.user.username)}</span></li>
        <li><button id="logout-btn" class="btn btn-danger btn-sm">Log Out</button></li>
      `;

      document.getElementById('logout-btn').addEventListener('click', async () => {
        await fetch('/api/logout', { method: 'POST' });
        window.location.href = '/login';
      });
    } else {
      navContainer.innerHTML = `
        <li><a href="/">Home</a></li>
        <li><a href="/resources">Resource Index</a></li>
        <li><a href="/login" class="btn btn-primary btn-sm">Log In / Register</a></li>
      `;
    }
  } catch (err) {
    console.error('Session check failed:', err);
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

document.addEventListener('DOMContentLoaded', initAuthHeader);