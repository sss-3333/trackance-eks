'use strict';
const statuses = ['Not Started', 'In Progress', 'Waiting on Client', 'Done'];
const el = id => document.getElementById(id);
let csrf = null;
let generation = 0;
let timer;
function toast(message) {
  el('toast').textContent = message;
  el('toast').classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(() => el('toast').classList.remove('show'), 3000);
}
function showLogin() {
  generation++;
  csrf = null;
  el('cards').replaceChildren();
  el('planner').hidden = true;
  el('account').hidden = true;
  el('initial').hidden = true;
  el('login-panel').hidden = false;
}
function showPlanner(user) {
  generation++;
  csrf = user.csrfToken;
  el('username').textContent = user.username;
  el('login-panel').hidden = true;
  el('initial').hidden = true;
  el('planner').hidden = false;
  el('account').hidden = false;
}
async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (csrf && method !== 'GET') headers['X-CSRF-Token'] = csrf;
  const response = await fetch('/api' + path, { method, headers, credentials:'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body) });
  if (response.status === 401 && path !== '/login') showLogin();
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Request failed (' + response.status + ')');
  }
  return response.status === 204 ? null : response.json();
}
function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}
function button(label, className, callback) {
  const b = element('button', className, label);
  b.type = 'button';
  b.addEventListener('click', callback);
  return b;
}
function values(form) { return Object.fromEntries(new FormData(form)); }
function edit(card, project) {
  const form = element('form');
  for (const [name, label, max] of [['name','Project name',255],['client','Client',255],['deadline','Deadline (optional)',10],['nextAction','Next action',2000]]) {
    const l = element('label', name === 'nextAction' ? 'wide' : '', label);
    const input = element('input');
    input.name = name; input.value = project[name] || ''; input.maxLength = max;
    if (name === 'deadline') input.type = 'date';
    input.required = ['name','client'].includes(name);
    l.append(input); form.append(l);
  }
  const save = element('button', '', 'Save'); save.type = 'submit';
  form.append(save, button('Cancel','secondary',() => card.replaceWith(render(project))));
  form.addEventListener('submit', async event => {
    event.preventDefault(); save.disabled = true;
    try { await api('/projects/' + project.id, { method:'PATCH', body:values(form) }); await load(); toast('Project updated'); }
    catch(error) { toast(error.message); } finally { save.disabled = false; }
  });
  card.replaceChildren(form);
}
function render(project) {
  const card = element('article','card');
  card.dataset.status = project.status;
  const top = element('div','card-top');
  const actions = element('div','card-actions');
  const status = element('select');
  status.setAttribute('aria-label', 'Status of ' + project.name);
  for (const name of statuses) {
    const opt = element('option','',name); opt.value = name; opt.selected = name === project.status; status.append(opt);
  }
  status.addEventListener('change', async () => {
    status.disabled = true;
    try { await api('/projects/' + project.id, { method:'PATCH', body:{ status: status.value } }); await load(); toast('Status updated'); }
    catch(error) { status.value = project.status; toast(error.message); } finally { status.disabled = false; }
  });
  const editBtn = button('✎','icon-btn',() => edit(card,project));
  editBtn.setAttribute('aria-label','Edit project');
  const deleteBtn = button('✕','icon-btn',async () => {
    if (!confirm('Delete "' + project.name + '"?')) return;
    deleteBtn.disabled = true;
    try { await api('/projects/' + project.id,{ method:'DELETE' }); await load(); toast('Project deleted'); }
    catch(error) { toast(error.message); } finally { deleteBtn.disabled = false; }
  });
  deleteBtn.setAttribute('aria-label','Delete project');
  actions.append(status,editBtn,deleteBtn);
  top.append(element('span','card-name',project.name),actions);
  card.append(top,element('p','card-meta',project.client + (project.deadline ? ' · Due '+project.deadline : '') + (project.nextAction ? ' · '+project.nextAction : '')));
  return card;
}
async function load() {
  const current = generation;
  const projects = await api('/projects');
  if (current !== generation) return;
  el('count').textContent = '(' + projects.length + ')';
  el('cards').replaceChildren(...(projects.length ? projects.map(render) : [element('div','empty','No projects yet — add your first one above.')]));
}
el('login-form').addEventListener('submit',async event => {
  event.preventDefault();
  const form = event.target, submit = form.querySelector('button');
  submit.disabled = true; el('login-error').textContent = '';
  try { const user = await api('/login',{ method:'POST', body:values(form) }); form.reset(); showPlanner(user); await load(); }
  catch(error) { if (el('planner').hidden) el('login-error').textContent = error.message; else toast(error.message); }
  finally { submit.disabled = false; }
});
el('logout').addEventListener('click',async () => {
  try { await api('/logout',{method:'POST'}); showLogin(); }
  catch(error) { toast(error.message); }
});
el('add-form').addEventListener('submit',async event => {
  event.preventDefault(); const form = event.target, submit = form.querySelector('button'); submit.disabled = true;
  try { await api('/projects',{method:'POST',body:values(form)}); form.reset(); await load(); toast('Project added'); }
  catch(error) { toast(error.message); } finally { submit.disabled = false; }
});
el('refresh').addEventListener('click',() => load().catch(error => toast(error.message)));
(async () => {
  try { const user = await api('/me'); showPlanner(user); await load(); }
  catch(error) { if (!el('login-panel').hidden) return; el('initial').textContent = 'Could not connect. Please refresh to try again.'; toast(error.message); }
})();
