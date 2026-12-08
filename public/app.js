// public/app.js — Plain browser JS talking to the Express backend
const TOKEN_KEY = 'noted_token';

const authView = document.getElementById('authView');
const notesView = document.getElementById('notesView');
const userBox = document.getElementById('userBox');
const userEmail = document.getElementById('userEmail');
const logoutBtn = document.getElementById('logoutBtn');
const toastEl = document.getElementById('toast');

const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const tabs = document.querySelectorAll('.tab');

const noteForm = document.getElementById('noteForm');
const formTitle = document.getElementById('formTitle');
const saveBtn = document.getElementById('saveBtn');
const cancelEditBtn = document.getElementById('cancelEditBtn');

const searchInput = document.getElementById('search');
const sortSelect = document.getElementById('sort');
const startDateInput = document.getElementById('startDate');
const endDateInput = document.getElementById('endDate');
const showDeletedInput = document.getElementById('showDeleted');

const listInfo = document.getElementById('listInfo');
const notesList = document.getElementById('notesList');
const loadMoreBtn = document.getElementById('loadMoreBtn');

let nextCursor = null;
let loadedNotes = [];
let toastTimer = null;

function showToast(msg, isError = false) {
  toastEl.textContent = msg;
  toastEl.className = isError ? 'toast error' : 'toast';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 3200);
}

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

// Helper for calling our backend endpoints with JSON + Bearer JWT
async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    // If token expired while logged in, return to login screen
    if (res.status === 401 && path !== '/auth/login') {
      logout(false);
    }
    throw new Error(data.error || data.message || `Request failed (${res.status})`);
  }
  return data;
}

// ----- Tabs (Log in / Register) -----
function switchTab(tabName) {
  tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === tabName));
  loginForm.classList.toggle('hidden', tabName !== 'login');
  registerForm.classList.toggle('hidden', tabName !== 'register');
}

tabs.forEach((tab) => {
  tab.addEventListener('click', () => switchTab(tab.dataset.tab));
});

// ----- Auth flows -----
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = loginForm.email.value.trim();
  const password = loginForm.password.value;
  try {
    const res = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setToken(res.accessToken);
    loginForm.reset();
    showApp(res.user);
    showToast('Logged in');
  } catch (err) {
    showToast(err.message, true);
  }
});

registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = registerForm.name.value.trim();
  const email = registerForm.email.value.trim();
  const password = registerForm.password.value;
  try {
    await api('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, ...(name ? { name } : {}) }),
    });
    // Log straight in after registering so user doesn't have to type password twice
    const loginRes = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setToken(loginRes.accessToken);
    registerForm.reset();
    showApp(loginRes.user);
    showToast('Account created!');
  } catch (err) {
    showToast(err.message, true);
  }
});

function logout(notify = true) {
  setToken(null);
  loadedNotes = [];
  nextCursor = null;
  notesList.innerHTML = '';
  resetNoteForm();
  userBox.classList.add('hidden');
  notesView.classList.add('hidden');
  authView.classList.remove('hidden');
  if (notify) showToast('Logged out');
}

logoutBtn.addEventListener('click', () => logout(true));

function showApp(user) {
  userEmail.textContent = user.name ? `${user.name} (${user.email})` : user.email;
  authView.classList.add('hidden');
  userBox.classList.remove('hidden');
  notesView.classList.remove('hidden');
  loadNotes(true);
}

// ----- Notes CRUD & Cursor Pagination -----
async function loadNotes(reset = true) {
  if (reset) {
    nextCursor = null;
    loadedNotes = [];
  }

  const params = new URLSearchParams({ limit: '10', sort: sortSelect.value });
  if (searchInput.value.trim()) params.set('search', searchInput.value.trim());
  if (startDateInput.value) params.set('startDate', startDateInput.value);
  if (endDateInput.value) params.set('endDate', endDateInput.value);
  if (showDeletedInput.checked) params.set('deleted', 'true');
  if (!reset && nextCursor) params.set('cursor', nextCursor);

  loadMoreBtn.disabled = true;
  try {
    const res = await api(`/notes?${params.toString()}`);
    loadedNotes = reset ? res.data : loadedNotes.concat(res.data);
    nextCursor = res.pagination.nextCursor;

    renderNotes();
    loadMoreBtn.classList.toggle('hidden', !res.pagination.hasMore);
  } catch (err) {
    showToast(err.message, true);
  } finally {
    loadMoreBtn.disabled = false;
  }
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString();
}

function renderNotes() {
  notesList.innerHTML = '';

  if (loadedNotes.length === 0) {
    listInfo.textContent = '';
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = showDeletedInput.checked ? 'No deleted notes found.' : 'No notes yet — add one above!';
    notesList.appendChild(li);
    return;
  }

  listInfo.textContent = `Showing ${loadedNotes.length} note${loadedNotes.length === 1 ? '' : 's'}${nextCursor ? ' (more available)' : ''}`;

  for (const note of loadedNotes) {
    const li = document.createElement('li');
    li.className = note.deleted_at ? 'note deleted' : 'note';

    const head = document.createElement('div');
    head.className = 'note-head';

    const titleEl = document.createElement('h3');
    titleEl.textContent = note.title;
    if (note.deleted_at) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = 'Deleted';
      titleEl.appendChild(badge);
    }
    head.appendChild(titleEl);

    if (!note.deleted_at) {
      const actions = document.createElement('div');
      actions.className = 'actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-light btn-small';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => startEdit(note));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-small';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', () => deleteNote(note.id));

      actions.append(editBtn, delBtn);
      head.appendChild(actions);
    }

    li.appendChild(head);

    if (note.body) {
      const bodyEl = document.createElement('p');
      bodyEl.textContent = note.body;
      li.appendChild(bodyEl);
    }

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `#${note.id} · Created ${formatDate(note.created_at)}` +
      (note.deleted_at ? ` · Deleted ${formatDate(note.deleted_at)}` : '');
    li.appendChild(meta);

    notesList.appendChild(li);
  }
}

function startEdit(note) {
  noteForm.id.value = String(note.id);
  noteForm.title.value = note.title;
  noteForm.body.value = note.body || '';
  formTitle.textContent = `Edit note #${note.id}`;
  saveBtn.textContent = 'Save changes';
  cancelEditBtn.classList.remove('hidden');
  noteForm.title.focus();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetNoteForm() {
  noteForm.reset();
  noteForm.id.value = '';
  formTitle.textContent = 'New note';
  saveBtn.textContent = 'Add note';
  cancelEditBtn.classList.add('hidden');
}

cancelEditBtn.addEventListener('click', resetNoteForm);

noteForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = noteForm.id.value;
  const title = noteForm.title.value.trim();
  const body = noteForm.body.value.trim();

  if (!title) {
    showToast('Title cannot be empty', true);
    return;
  }

  saveBtn.disabled = true;
  try {
    if (id) {
      await api(`/notes/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ title, body: body || null }),
      });
      showToast('Note updated');
    } else {
      await api('/notes', {
        method: 'POST',
        body: JSON.stringify({ title, ...(body ? { body } : {}) }),
      });
      showToast('Note created');
    }
    resetNoteForm();
    loadNotes(true);
  } catch (err) {
    showToast(err.message, true);
  } finally {
    saveBtn.disabled = false;
  }
});

async function deleteNote(id) {
  try {
    await api(`/notes/${id}`, { method: 'DELETE' });
    if (noteForm.id.value === String(id)) resetNoteForm();
    showToast('Note moved to deleted');
    loadNotes(true);
  } catch (err) {
    showToast(err.message, true);
  }
}

// ----- Filter & Pagination listeners -----
let searchTimer = null;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadNotes(true), 300);
});

sortSelect.addEventListener('change', () => loadNotes(true));
startDateInput.addEventListener('change', () => loadNotes(true));
endDateInput.addEventListener('change', () => loadNotes(true));
showDeletedInput.addEventListener('change', () => loadNotes(true));
loadMoreBtn.addEventListener('click', () => loadNotes(false));

// ----- Restore session on page refresh -----
(async function init() {
  if (!getToken()) return;
  try {
    const user = await api('/me');
    showApp(user);
  } catch {
    logout(false);
  }
})();

