const base = 'https://kuhxuovjlukxdzjnsyzt.supabase.co';
const publishableKey = "sb_publishable_ONExiZZVqMmaEPkJfXGEPw_J1ohmmpV";
const byId = (id) => document.getElementById(id);
let accessToken = '';
let busy = false;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function notice(message, error = false) {
  const status = byId('notice');
  status.textContent = message;
  status.dataset.error = error;
  status.hidden = !message;
}

function signedOut() {
  accessToken = '';
  byId('dashboard').hidden = true;
  byId('signin').hidden = false;
  byId('logout').hidden = true;
  document.querySelector('nav').hidden = true;
  for (const id of ['metrics','mission-list','employee-list','department-list','activity']) byId(id).replaceChildren();
  byId('mission-form').reset();
  byId('mission-form').hidden = true;
}

async function request(path, data) {
  const headers = { apikey: publishableKey, 'Content-Type': 'application/json' };
  if (accessToken) headers.Authorization = 'Bearer ' + accessToken;
  const response = await fetch(base + path, {
    method: 'POST', headers, body: JSON.stringify(data), signal: AbortSignal.timeout(15000)
  });
  const result = await response.json();
  if (response.status === 401 || response.status === 403) signedOut();
  if (!response.ok) throw new Error(result.message || result.msg || 'The request failed. Try again.');
  return result;
}

function rpc(action, payload = {}) {
  return request('/rest/v1/rpc/ai_company_hq', { action, payload });
}

async function perform(button, callback) {
  if (busy) return;
  busy = true;
  button.disabled = true;
  byId('logout').disabled = true;
  notice('Working…');
  try {
    await callback();
    notice('');
  } catch (error) {
    notice(error.message, true);
  } finally {
    button.disabled = false;
    byId('logout').disabled = false;
    busy = false;
  }
}

function action(label, callback) {
  const button = node('button', label, 'quiet');
  button.type = 'button';
  button.addEventListener('click', () => perform(button, callback));
  return button;
}

function fill(id, values, render, empty) {
  byId(id).replaceChildren(...(values.length ? values.map(render) : [node('p', empty)]));
}

async function refresh() {
  const data = await rpc('dashboard');
  const departmentNames = new Map(data.departments.map((d) => [d.id, d.name]));
  byId('execution').textContent = 'Automated execution ' + (data.execution_paused ? 'paused' : 'enabled');
  fill('metrics', [['Open missions', data.open_missions], ['Employee profiles', data.employees.length],
    ['Departments', data.departments.length], ['Financial data', 'Unconnected']], ([label, value]) => {
    const metric = node('div', undefined, 'metric');
    metric.append(node('small', label), node('strong', value));
    return metric;
  });
  const select = byId('mission-form').elements.department_id;
  const selection = select.value;
  select.replaceChildren(...data.departments.map((d) => new Option(d.name, d.id)));
  if (departmentNames.has(selection)) select.value = selection;
  fill('mission-list', data.missions, (mission) => {
    const row = node('article', undefined, 'row');
    row.append(node('h3', mission.title), node('p', mission.objective),
      node('p', [departmentNames.get(mission.department_id), mission.priority, mission.status].join(' · ')));
    const plan = data.plans?.[mission.id];
    if (plan) {
      const details = node('details', undefined, 'card');
      details.open = true;
      details.append(node('summary', 'Alex’s plan · ' + plan.mode));
      const list = node('ol');
      for (const assignment of plan.assignments) {
        const item = node('li');
        item.append(node('strong', assignment.owner), node('p', assignment.deliverable),
          node('p', 'Acceptance: ' + assignment.acceptance));
        if (assignment.dependency) item.append(node('p', 'Dependency: ' + assignment.dependency));
        list.append(item);
      }
      details.append(list, node('p', plan.review));
      row.append(details);
    }
    if (mission.status === 'Open') {
      const actions = node('div', undefined, 'actions');
      actions.append(action(plan ? 'Regenerate plan' : 'Generate plan', async () => {
        await rpc('generate_plan', { id: mission.id });
        await refresh();
      }));
      actions.append(action('Generate with Gemini', async () => {
        const approved = window.confirm('Send this mission, Alex’s instructions, and the employee roles to Gemini? Only continue if they contain no personal, confidential, or sensitive information. Free-tier input may be used to improve Google products. On a prepaid project, this uses one approved attempt from your existing credits.');
        if (!approved) return;
        await request('/functions/v1/hq-alex-plan', { missionId: mission.id, approve: true, nonSensitive: true });
        await refresh();
      }));
      for (const [label, status] of [['Complete','Completed'],['Cancel','Cancelled']]) {
        actions.append(action(label, async () => {
          await rpc('close_mission', { id: mission.id, status });
          await refresh();
        }));
      }
      row.append(actions);
    }
    return row;
  }, 'No missions yet.');
  fill('employee-list', data.employees, (employee) => {
    const card = node('article', undefined, 'card');
    card.append(node('h3', employee.name), node('p', employee.role),
      node('small', employee.paused ? 'Paused' : 'Available'));
    const label = node('label', 'Instructions');
    const input = node('textarea');
    input.maxLength = 4000;
    input.value = employee.instructions;
    label.append(input);
    const actions = node('div', undefined, 'actions');
    const save = async (paused) => {
      if (!input.value.trim()) throw new Error('Enter employee instructions.');
      await rpc('update_employee', { id: employee.id, instructions: input.value, paused });
      await refresh();
    };
    actions.append(action('Save', () => save(employee.paused)),
      action(employee.paused ? 'Resume' : 'Pause', () => save(!employee.paused)));
    card.append(label, actions);
    return card;
  });
  fill('department-list', data.departments, (department) => {
    const card = node('article', undefined, 'card');
    card.append(node('h3', department.name), node('p', department.stage));
    return card;
  });
  const activityLabels = { generate_plan: 'Alex’s plan saved', create_mission: 'Mission created', close_mission: 'Mission closed', update_employee: 'Employee updated' };
  fill('activity', data.activity, (entry) => node('p',
    activityLabels[entry.action] + ' · ' + new Date(entry.created_at).toLocaleString(), 'row'), 'No activity yet.');
}

byId('login').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  perform(event.submitter, async () => {
    const credentials = Object.fromEntries(new FormData(form));
    form.elements.password.value = '';
    const session = await request('/auth/v1/token?grant_type=password', credentials);
    accessToken = session.access_token;
    try { await refresh(); } catch (error) { signedOut(); throw error; }
    form.reset();
    byId('signin').hidden = true;
    byId('dashboard').hidden = false;
    byId('logout').hidden = false;
    document.querySelector('nav').hidden = false;
  });
});

byId('logout').addEventListener('click', () => perform(byId('logout'), async () => {
  try { await request('/auth/v1/logout?scope=local', {}); } finally { signedOut(); }
}));
byId('new-mission').addEventListener('click', () => {
  const form = byId('mission-form');
  form.hidden = !form.hidden;
  if (!form.hidden) form.elements.title.focus();
});
byId('mission-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  perform(event.submitter, async () => {
    await rpc('create_mission', Object.fromEntries(new FormData(form)));
    form.reset();
    form.hidden = true;
    await refresh();
  });
});
const root = document.documentElement;
root.dataset.theme = localStorage.getItem('hq-theme') || 'dark';
byId('theme').addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('hq-theme', root.dataset.theme);
});
