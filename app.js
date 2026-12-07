'use strict';

// Application state and guarded browser persistence.
const $ = (selector) => document.querySelector(selector);
const taskKey = 'my-tasks-v1';
const themeKey = 'my-tasks-theme-v1';
const cloneSamples = () => SAMPLE_TASKS.map((task) => ({ ...task }));
function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, value); } catch { /* Storage may be unavailable. */ }
}
function loadTasks() {
  try {
    const saved = JSON.parse(read(taskKey));
    if (Array.isArray(saved) && saved.every((t) => t && typeof t.id === 'string' && typeof t.text === 'string' && typeof t.completed === 'boolean') && new Set(saved.map((t) => t.id)).size === saved.length) return saved;
  } catch { /* Restore the sample data if storage is invalid. */ }
  return cloneSamples();
}
let tasks = loadTasks();
let filter = 'all';
let sortIndex = 0;
let undoSnapshot = null;
let editId = null;
const sorts = ['Original', 'A–Z', 'Active first'];

// Reusable DOM components; user text is never inserted as HTML.
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function icon(name) {
  const node = element('span', 'material-symbols-outlined', name);
  node.setAttribute('aria-hidden', 'true');
  return node;
}
function actionButton(action, symbol, label) {
  const button = element('button', `icon-button ${action}-button`);
  button.type = 'button';
  button.dataset.action = action;
  button.setAttribute('aria-label', label);
  button.title = label;
  button.append(icon(symbol));
  return button;
}
function taskItem(task) {
  const row = element('li', `todo-item${task.completed ? ' completed' : ''}`);
  row.dataset.id = task.id;
  const label = element('label', 'todo-content');
  const checkbox = element('input', 'checkbox');
  checkbox.type = 'checkbox';
  checkbox.checked = task.completed;
  checkbox.dataset.action = 'toggle';
  label.append(checkbox, element('span', 'todo-text', task.text));
  const actions = element('div', 'task-actions');
  actions.append(actionButton('edit', 'edit', `Edit ${task.text}`), actionButton('delete', 'delete', `Delete ${task.text}`));
  row.append(label, actions);
  return row;
}
function visibleTasks() {
  const visible = tasks.filter((task) => filter === 'all' || (filter === 'completed' ? task.completed : !task.completed));
  if (sortIndex === 1) visible.sort((a, b) => a.text.localeCompare(b.text));
  if (sortIndex === 2) visible.sort((a, b) => Number(a.completed) - Number(b.completed));
  return visible;
}
function render() {
  const completed = tasks.filter((task) => task.completed).length;
  const visible = visibleTasks();
  $('#remaining').textContent = tasks.length - completed;
  $('#completed').textContent = completed;
  $('#total').textContent = tasks.length;
  $('#percent').textContent = `${tasks.length ? Math.round(completed / tasks.length * 100) : 0}%`;
  $('#progress-label').textContent = `${completed} of ${tasks.length} tasks completed`;
  $('#progress').max = Math.max(1, tasks.length);
  $('#progress').value = completed;
  $('#count').textContent = `${visible.length} ${visible.length === 1 ? 'task' : 'tasks'}`;
  $('#task-list').replaceChildren(...visible.map(taskItem));
  $('#empty').hidden = visible.length > 0;
  $('#empty p').textContent = tasks.length ? 'No tasks match this filter.' : 'No tasks yet. Add your first task above.';
  $('#clear').disabled = completed === 0;
  $('#sort-label').textContent = sorts[sortIndex];
  document.querySelectorAll('[data-filter]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.filter === filter)));
}
function notify(message) {
  $('#notice').textContent = message;
  $('#undo').hidden = undoSnapshot === null;
}
function commit(message, next) {
  undoSnapshot = tasks.map((task) => ({ ...task }));
  tasks = next;
  write(taskKey, JSON.stringify(tasks));
  render();
  notify(message);
}
function focusTask(id, action) {
  const row = Array.from($('#task-list').children).find((item) => item.dataset.id === id);
  const target = row?.querySelector(`[data-action="${action}"]`);
  (target || $('#task-input')).focus();
}

// Task creation, filtering, sorting and delegated row actions.
$('#add-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = $('#task-input');
  const text = input.value.trim();
  if (!text) { input.setCustomValidity('Enter a task description.'); input.reportValidity(); return; }
  const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  if (filter === 'completed') filter = 'all';
  commit('Task added.', [...tasks, { id, text, completed: false }]);
  input.value = '';
  input.focus();
});
$('#task-input').addEventListener('input', (event) => event.target.setCustomValidity(''));
$('.filters').addEventListener('click', (event) => {
  const button = event.target.closest('[data-filter]');
  if (!button) return;
  filter = button.dataset.filter;
  render();
});
$('#sort').addEventListener('click', () => {
  sortIndex = (sortIndex + 1) % sorts.length;
  render();
});
$('#task-list').addEventListener('change', (event) => {
  if (event.target.dataset.action !== 'toggle') return;
  const id = event.target.closest('li').dataset.id;
  const completed = event.target.checked;
  commit(completed ? 'Task completed.' : 'Task reopened.', tasks.map((task) => task.id === id ? { ...task, completed } : task));
  focusTask(id, 'toggle');
});
$('#task-list').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = button.closest('li').dataset.id;
  const task = tasks.find((item) => item.id === id);
  if (button.dataset.action === 'delete') {
    commit('Task deleted.', tasks.filter((item) => item.id !== id));
    $('#undo').focus();
  } else if (button.dataset.action === 'edit') {
    editId = id;
    $('#edit-input').setCustomValidity('');
    $('#edit-input').value = task.text;
    $('#edit-dialog').showModal();
    $('#edit-input').focus();
    $('#edit-input').select();
  }
});
$('#edit-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = $('#edit-input');
  const text = input.value.trim();
  if (!text) { input.setCustomValidity('Enter a task description.'); input.reportValidity(); return; }
  const id = editId;
  commit('Task updated.', tasks.map((task) => task.id === id ? { ...task, text } : task));
  $('#edit-dialog').close();
  focusTask(id, 'edit');
});
$('#edit-input').addEventListener('input', (event) => event.target.setCustomValidity(''));
$('#cancel-edit').addEventListener('click', () => $('#edit-dialog').close());
$('#clear').addEventListener('click', () => {
  commit('Completed tasks cleared.', tasks.filter((task) => !task.completed));
  $('#undo').focus();
});
$('#restore').addEventListener('click', () => {
  if (!window.confirm('Replace your current tasks with the original sample tasks?')) return;
  filter = 'all';
  sortIndex = 0;
  commit('Sample tasks restored.', cloneSamples());
});
$('#undo').addEventListener('click', () => {
  if (!undoSnapshot) return;
  tasks = undoSnapshot;
  undoSnapshot = null;
  write(taskKey, JSON.stringify(tasks));
  render();
  notify('Last change undone.');
  $('#task-input').focus();
});

// Appearance: follow the system until the user chooses a theme.
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme(theme) {
  const dark = theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('#theme').replaceChildren(icon(dark ? 'light_mode' : 'dark_mode'));
  $('#theme').setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  $('#theme').title = dark ? 'Light mode' : 'Dark mode';
}
const savedTheme = read(themeKey);
applyTheme(['light', 'dark'].includes(savedTheme) ? savedTheme : systemTheme.matches ? 'dark' : 'light');
let explicitTheme = ['light', 'dark'].includes(savedTheme);
$('#theme').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  explicitTheme = true;
  write(themeKey, theme);
  applyTheme(theme);
});
systemTheme.addEventListener('change', (event) => {
  if (!explicitTheme) applyTheme(event.matches ? 'dark' : 'light');
});
render();
