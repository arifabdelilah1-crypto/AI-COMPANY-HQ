import { renderOffice } from './office.js';

const base = 'https://kuhxuovjlukxdzjnsyzt.supabase.co';
const publishableKey = "sb_publishable_ONExiZZVqMmaEPkJfXGEPw_J1ohmmpV";
const byId = (id) => document.getElementById(id);
let accessToken = '';
let busy = false;
let dashboardData;
let pendingGemini;
let missionFilter = 'All';
let reviewLoad = 0;
let reviewItems;
const views = ['overview','review','missions','employees','portfolio'];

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
  dashboardData = undefined;
  reviewItems = undefined;
  reviewLoad += 1;
  byId('review-screen').replaceChildren();
  byId('home-review-count').textContent = 'Loading';
  pendingGemini = undefined;
  if (byId('gemini-dialog').open) byId('gemini-dialog').close();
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
    method: 'POST', headers, body: JSON.stringify(data), signal: AbortSignal.timeout(path.startsWith('/functions/') ? 60000 : 15000)
  });
  const result = await response.json();
  if (response.status === 401 || response.status === 403) signedOut();
  if (!response.ok) throw new Error(result.message || result.msg || 'The request failed. Try again.');
  return result;
}

function rpc(action, payload = {}) {
  return request('/rest/v1/rpc/ai_company_hq', { action, payload });
}

async function perform(button, callback, { working = 'Working…', success = '' } = {}) {
  if (busy) return;
  busy = true;
  button.disabled = true;
  byId('logout').disabled = true;
  notice(working);
  try {
    await callback();
    notice(success);
  } catch (error) {
    notice(error.name === 'TimeoutError' ? 'The request timed out. Refresh the mission before trying again.' : error.message, true);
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
  dashboardData = data;
  const count = data.gemini_runs_remaining ?? 0;
  byId('execution').textContent = data.execution_paused
    ? 'Model planning paused' : count === 1 ? '1 model run available' : count + ' model runs available';
  fill('metrics', [['Open missions', data.open_missions], ['Employee profiles', data.employees.length],
    ['Departments', data.departments.length], ['Model runs', data.execution_paused ? 'Paused' : count]], ([label, value]) => {
    const metric = node('div', undefined, 'metric');
    metric.append(node('small', label), node('strong', value));
    return metric;
  });
  const select = byId('mission-form').elements.department_id;
  const selection = select.value;
  select.replaceChildren(...data.departments.map((d) => new Option(d.name, d.id)));
  if (data.departments.some((department) => department.id === selection)) select.value = selection;
  renderMissions();
  renderEmployees(data);
  renderOffice(byId('agency-floor'), data, (department, create) => {
    byId('mission-search').value = department?.name ?? '';
    byId('mission-status').value = 'All';
    missionFilter = 'All';
    renderMissions();
    if (create) {
      byId('home-new-mission').click();
      if (department) byId('mission-form').elements.department_id.value = department.id;
    } else location.hash = '#missions';
  });
  loadReviewScreen();
}

function evidenceTable(columns, rows) {
  const wrapper = node('div', undefined, 'evidence-scroll');
  const table = node('table');
  const head = table.createTHead().insertRow();
  for (const column of columns) {
    const th = node('th', column);
    th.scope = 'col';
    head.append(th);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) {
      const cell = row.insertCell();
      if (typeof value === 'string') cell.textContent = value;
      else cell.append(value);
    }
  }
  wrapper.append(table);
  return wrapper;
}

function showEvidence(container, report) {
  const formatter = new Intl.NumberFormat();
  container.replaceChildren(node('h4', 'Search Console evidence'),
    node('p', report.start_date + ' to ' + report.end_date + ' · ' + report.source, 'mission-meta'));
  const links = report.candidates.map((row) => {
    const link = node('a', new URL(row.page).pathname);
    link.href = row.page;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return [link, row.domain, formatter.format(row.impressions), formatter.format(row.clicks),
      row.ctr_pct + '%', String(row.average_position), row.observed_days + '/28'];
  });
  if (links.length) container.append(evidenceTable(['Page','Site','Impressions','Clicks','CTR','Avg. position','Days seen'], links));
  else container.append(node('p', 'No pages met the review criteria in this window.'));
  container.append(node('p', 'Candidates are indexed articles ranked by impressions. The screening thresholds are at least 50 impressions, CTR below 3%, average position 3–20, and at least 14 days of page data for the site. Review search intent and the live page before proposing a change.', 'mission-meta'));
  const coverage = node('details');
  coverage.append(node('summary', 'Site coverage and data limits'));
  coverage.append(node('p', 'The sync keeps a limited set of page rows per day. Days without rows are missing evidence, so these figures can be lower than full Search Console totals. The newest two complete Search Console dates are skipped because they may still change.', 'mission-meta'));
  coverage.append(evidenceTable(['Site','Days with page rows','Last observed date'], report.coverage.map((row) =>
    [row.domain, row.days_with_page_rows + '/28', row.last_observed_day || 'No rows'])));
  container.append(coverage);
}

function showRecipeProposals(container, missionId, proposals, isReviewPage = false) {
  container.replaceChildren(node('h4', 'Recipe refresh proposals'),
    node('p', 'Approval records your decision in HQ. It does not publish to WordPress.', 'mission-meta'));
  if (!proposals.length) container.append(node('p', 'No proposals have been prepared for this mission.'));
  for (const proposal of proposals) {
    const card = node('article', undefined, isReviewPage ? 'review-item' : 'row');
    const link = node('a', proposal.page_name);
    link.href = proposal.page_url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const heading = node('h5');
    heading.append(link);
    const ctr = (100 * proposal.clicks / proposal.impressions).toFixed(2);
    card.append(heading, node('span', proposal.status, 'status-pill'),
      node('p', proposal.evidence_start + ' to ' + proposal.evidence_end + ' · ' +
        new Intl.NumberFormat().format(proposal.impressions) + ' impressions · ' + ctr +
        '% CTR · ' + proposal.observed_days + '/28 days observed', 'mission-meta'),
      node('p', 'Current title: ' + proposal.current_title));
    if (proposal.proposed_title) card.append(node('p', 'Proposed title: ' + proposal.proposed_title));
    if (proposal.proposed_description) card.append(node('p', 'Proposed description: ' + proposal.proposed_description));
    card.append(node('p', proposal.editorial_note));
    if (proposal.status === 'Pending') {
      const actions = node('div', undefined, 'actions');
      for (const [label, decision] of [['Approve draft', 'Approved'], ['Reject draft', 'Rejected']]) {
        actions.append(action(label, async () => {
          const next = await request('/rest/v1/rpc/hq_recipe_proposals', {
            mission: missionId, proposal: proposal.id, decision
          });
          reviewItems = next;
          updateReviewCount();
          showRecipeProposals(container, missionId, next, isReviewPage);
          const updated = byId((isReviewPage ? 'queue-proposal-' : 'proposal-') + proposal.id);
          updated?.focus();
        }));
      }
      card.append(actions);
    }
    card.id = (isReviewPage ? 'queue-proposal-' : 'proposal-') + proposal.id;
    card.tabIndex = -1;
    container.append(card);
  }
}

function renderMissions() {
  if (!dashboardData) return;
  const data = dashboardData;
  const names = new Map(data.departments.map((department) => [department.id, department.name]));
  const filter = byId('mission-search').value.trim().toLowerCase();
  const visible = data.missions.filter((mission) =>
    (missionFilter === 'All' || mission.status === missionFilter) &&
    [mission.title, mission.objective, names.get(mission.department_id)].join(' ').toLowerCase().includes(filter));
  byId('mission-count').textContent = visible.length + (visible.length === 1 ? ' mission' : ' missions');
  fill('mission-list', visible, (mission) => {
    const row = node('article', undefined, 'row');
    const heading = node('div', undefined, 'mission-heading');
    heading.append(node('h3', mission.title), node('span', mission.status, 'status-pill'));
    const meta = node('p', names.get(mission.department_id) + ' · ' + mission.priority, 'mission-meta');
    row.append(heading, meta, node('p', mission.objective));
    const plan = data.plans?.[mission.id];
    if (plan) {
      const details = node('details', undefined, 'card');
      details.id = 'plan-' + mission.id;
      details.open = visible.length === 1;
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
    if (mission.department_id === 'recipes') {
      const evidence = node('section', undefined, 'evidence card');
      evidence.hidden = true;
      const loadEvidence = action('View Search Console evidence', async () => {
        if (!evidence.hidden) {
          evidence.hidden = true;
          loadEvidence.textContent = 'View Search Console evidence';
        } else {
          if (!evidence.childElementCount) {
            showEvidence(evidence, await request('/rest/v1/rpc/hq_recipe_refresh_evidence', { mission_id: mission.id }));
          }
          evidence.hidden = false;
          loadEvidence.textContent = 'Hide Search Console evidence';
        }
        loadEvidence.setAttribute('aria-expanded', String(!evidence.hidden));
      });
      loadEvidence.setAttribute('aria-expanded', 'false');
      if (mission.id === recipeReviewMission()?.id) {
        const reviewLink = node('a', 'Review drafts', 'button-link');
        reviewLink.href = '#review';
        const topActions = node('div', undefined, 'actions');
        topActions.append(reviewLink, loadEvidence);
        row.append(topActions, evidence);
      } else {
      const proposals = node('section', undefined, 'evidence card');
      proposals.hidden = true;
      const review = action('Review refresh proposals', async () => {
        if (!proposals.hidden) {
          proposals.hidden = true;
          review.textContent = 'Review refresh proposals';
        } else {
          showRecipeProposals(proposals, mission.id,
            await request('/rest/v1/rpc/hq_recipe_proposals', { mission: mission.id }));
          proposals.hidden = false;
          review.textContent = 'Hide refresh proposals';
        }
        review.setAttribute('aria-expanded', String(!proposals.hidden));
      });
      review.setAttribute('aria-expanded', 'false');
      const evidenceActions = node('div', undefined, 'actions');
      evidenceActions.append(loadEvidence, review);
      row.append(evidenceActions, evidence, proposals);
      }
    }
    if (mission.status === 'Open') {
      const actions = node('div', undefined, 'actions');
      actions.append(action(plan ? 'Regenerate plan' : 'Generate plan', async () => {
        await rpc('generate_plan', { id: mission.id });
        await refresh();
      }));
      const unavailable = data.execution_paused || !data.gemini_runs_remaining;
      for (const [provider, label] of [['gemini', 'Gemini'], ['deepseek', 'DeepSeek']].reverse()) {
        const button = node('button', 'Generate with ' + label, provider === 'deepseek' ? 'quiet' : undefined);
        button.type = 'button';
        button.disabled = unavailable;
        button.addEventListener('click', () => {
          if (busy) return;
          pendingGemini = { id: mission.id, button, provider, label };
          byId('gemini-title').textContent = 'Generate with ' + label;
          byId('provider-name').textContent = label;
          byId('gemini-mission').textContent = mission.title;
          byId('gemini-dialog').returnValue = '';
          byId('gemini-dialog').showModal();
        });
        actions.prepend(button);
      }
      if (unavailable) row.append(node('p', data.execution_paused
        ? 'Model planning is paused. Rules-based planning is available.' : 'No model runs left. Rules-based planning is available.', 'mission-meta'));
      for (const [label, status] of [['Complete','Completed'],['Cancel','Cancelled']]) {
        actions.append(action(label, async () => {
          await rpc('close_mission', { id: mission.id, status });
          await refresh();
        }));
      }
      row.append(actions);
    }
    return row;
  }, data.missions.length ? 'No missions match your filters.' : 'No missions yet. Create one to get started.');
}

function renderEmployees(data) {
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
  const activityLabels = { review_recipe_proposal: 'Recipe proposal reviewed', generate_plan: 'Alex’s plan saved', create_mission: 'Mission created', close_mission: 'Mission closed', update_employee: 'Employee updated' };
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
  byId('new-mission').textContent = form.hidden ? 'New mission' : 'Close form';
  byId('new-mission').setAttribute('aria-expanded', String(!form.hidden));
  if (!form.hidden) form.elements.title.focus();
});
byId('mission-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  perform(event.submitter, async () => {
    await rpc('create_mission', Object.fromEntries(new FormData(form)));
    form.reset();
    form.hidden = true;
    byId('new-mission').textContent = 'New mission';
    byId('new-mission').setAttribute('aria-expanded', 'false');
    missionFilter = 'All';
    byId('mission-status').value = 'All';
    byId('mission-search').value = '';
    await refresh();
  });
});
byId('mission-search').addEventListener('input', renderMissions);
byId('mission-status').addEventListener('change', (event) => {
  missionFilter = event.target.value;
  renderMissions();
});
byId('gemini-dialog').addEventListener('close', () => {
  const selection = pendingGemini;
  pendingGemini = undefined;
  if (!selection || byId('gemini-dialog').returnValue !== 'approve') return;
  perform(selection.button, async () => {
    try {
      await request('/functions/v1/hq-alex-plan', { missionId: selection.id, provider: selection.provider, approve: true, nonSensitive: true });
    } catch (error) {
      if (accessToken) await refresh().catch(() => {});
      throw error;
    }
    await refresh();
    const draft = byId('plan-' + selection.id);
    if (draft) draft.open = true;
  }, { working: 'Alex is drafting with ' + selection.label + '…', success: selection.label + ' draft saved.' });
});
byId('gemini-dialog').addEventListener('cancel', () => {
  pendingGemini = undefined;
});
function recipeReviewMission() {
  return dashboardData?.missions?.find((mission) => mission.department_id === 'recipes' &&
    mission.title === 'Identify three recipe pages to refresh');
}

function updateReviewCount() {
  if (!reviewItems) return;
  const pending = reviewItems.filter((item) => item.status === 'Pending').length;
  byId('home-review-count').textContent = pending
    ? pending + (pending === 1 ? ' draft to review' : ' drafts to review')
    : 'No pending drafts';
}

async function loadReviewScreen() {
  const screen = byId('review-screen');
  const mission = recipeReviewMission();
  const load = ++reviewLoad;
  if (!mission) {
    reviewItems = [];
    updateReviewCount();
    screen.replaceChildren(node('p', 'There are no recipe drafts ready for review.'));
    return;
  }
  if (!reviewItems) screen.replaceChildren(node('p', 'Loading recipe drafts…'));
  try {
    const drafts = await request('/rest/v1/rpc/hq_recipe_proposals', { mission: mission.id });
    if (load !== reviewLoad) return;
    reviewItems = drafts;
    updateReviewCount();
    showRecipeProposals(screen, mission.id, drafts, true);
  } catch {
    if (load !== reviewLoad) return;
    byId('home-review-count').textContent = 'Open to retry';
    const retry = node('button', 'Retry');
    retry.type = 'button';
    retry.addEventListener('click', loadReviewScreen);
    screen.replaceChildren(node('p', 'Could not load drafts. Try again.'), retry);
  }
}

function updateNavigation(focusHeading = false) {
  const view = views.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
  for (const id of views) byId(id).hidden = id !== view;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (focusHeading && !byId('dashboard').hidden) {
    byId(view).querySelector('h1')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}
byId('home-new-mission').addEventListener('click', () => {
  location.hash = '#missions';
  updateNavigation();
  if (byId('mission-form').hidden) byId('new-mission').click();
  byId('mission-form').elements.title.focus();
});
window.addEventListener('hashchange', () => updateNavigation(!document.activeElement?.closest('#mission-form')));
updateNavigation();
const root = document.documentElement;
root.dataset.theme = localStorage.getItem('hq-theme') || 'dark';
byId('theme').addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('hq-theme', root.dataset.theme);
});
