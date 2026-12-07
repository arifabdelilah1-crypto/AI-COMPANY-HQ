// AI Company HQ — office interface.
// Backend contract (unchanged): public.ai_company_hq (dashboard, create_mission, generate_plan,
// close_mission, update_employee), hq_recipe_proposals, hq_recipe_refresh_evidence and the
// hq-alex-plan edge function. Draft approval only records a decision in HQ.

export const APP_VERSION = '2026-12-07.2';
const base = 'https://kuhxuovjlukxdzjnsyzt.supabase.co';
const publishableKey = 'sb_publishable_ONExiZZVqMmaEPkJfXGEPw_J1ohmmpV';

// Room layout and suggested contacts. Contacts are display suggestions only; the backend
// does not persist employee-to-department assignments.
const ROOMS = [
  { id: 'ceo', name: 'Alex’s office', short: 'CEO office', icon: '◆', tone: 'sand', team: ['alex', 'sarah'],
    purpose: 'Give Alex a mission and follow every mission’s status.' },
  { id: 'recipes', name: 'Recipe & SEO studio', icon: '✿', tone: 'sage', team: ['emma', 'nora', 'lina', 'daniel'],
    purpose: 'Recipe blogs, Search Console evidence and refresh drafts.' },
  { id: 'youtube', name: 'YouTube studio', icon: '▶', tone: 'clay', team: ['adam', 'daniel'],
    purpose: 'Short Viral channels and video production missions.' },
  { id: 'kdp', name: 'KDP studio', icon: '▤', tone: 'violet', team: ['daniel', 'sarah'],
    purpose: 'Amazon KDP books and printables.' },
  { id: 'meeting', name: 'Meeting room', icon: '✓', tone: 'wood', team: ['alex', 'daniel'],
    purpose: 'Approval desk: every draft waiting for your decision.' },
  { id: 'affiliate', name: 'Affiliate office', icon: '↗', tone: 'amber', team: ['emma', 'sarah'],
    purpose: 'Amazon affiliate links and revenue missions.' },
  { id: 'digitech', name: 'Digitech Maroc', icon: '✦', tone: 'blue', team: ['adam', 'emma'],
    purpose: 'Industrial digitalisation leads, site and offers.' },
  { id: 'etsy', name: 'Etsy studio', icon: '✎', tone: 'rose', team: [],
    purpose: 'Planned department. Missions can be created to prepare it.' },
  { id: 'beauty', name: 'Beauty e-commerce', icon: '✧', tone: 'teal', team: [],
    purpose: 'Planned department: nails, lashes and wigs stores.' },
];
const LEGACY = { overview: 'office', review: 'room/meeting', missions: 'room/ceo', employees: 'team', portfolio: 'office' };
const ACTIVITY = {
  approve_mission_plan: 'Mission plan approved', request_mission_plan_changes: 'Changes requested for mission plan', review_recipe_proposal: 'Draft decision recorded', generate_plan: 'Alex saved a plan',
  create_mission: 'Mission created', close_mission: 'Mission closed', update_employee: 'Employee instructions updated' };

const $ = (id) => document.getElementById(id);
let token = '';
let data;
let proposals = {}; // missionId -> array
let busy = false;
let pendingProvider;
let pendingRoute = '';

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) if (child !== null && child !== undefined && child !== false)
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  return node;
}

function notice(message, error = false) {
  const box = $('notice');
  box.textContent = message;
  box.dataset.error = error;
  box.hidden = !message;
  if (message && !error) setTimeout(() => { if (box.textContent === message) box.hidden = true; }, 4000);
}

// ---------- API ----------
async function request(path, body) {
  const headers = { apikey: publishableKey, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body),
    signal: AbortSignal.timeout(path.startsWith('/functions/') ? 60000 : 15000) });
  const result = await response.json().catch(() => ({}));
  if (response.status === 401 || response.status === 403) signOut();
  if (!response.ok) throw new Error(result.message || result.msg || 'The request failed. Try again.');
  return result;
}
const rpc = (action, payload = {}) => request('/rest/v1/rpc/ai_company_hq', { action, payload });

async function perform(button, work, { working = 'Working…', success = '' } = {}) {
  if (busy) return;
  busy = true;
  if (button) button.disabled = true;
  notice(working);
  try { await work(); notice(success); }
  catch (error) { notice(error.name === 'TimeoutError' ? 'The request timed out. Refresh before trying again.' : error.message, true); }
  finally { if (button) button.disabled = false; busy = false; }
}

async function load() {
  data = await rpc('dashboard');
  const recipeMissions = data.missions.filter((m) => m.department_id === 'recipes');
  const next = {};
  await Promise.all(recipeMissions.map(async (mission) => {
    try { next[mission.id] = await request('/rest/v1/rpc/hq_recipe_proposals', { mission: mission.id }); }
    catch { next[mission.id] = proposals[mission.id] || []; }
  }));
  proposals = next;
}

// ---------- Derived state ----------
const departmentName = (id) => data.departments.find((d) => d.id === id)?.name || 'CEO office';
const employee = (id) => data.employees.find((e) => e.id === id || e.name.toLowerCase() === id);
const pendingDrafts = (missionId) => (proposals[missionId] || []).filter((p) => p.status === 'Pending');
const allPendingDrafts = () => Object.entries(proposals).flatMap(([missionId, list]) =>
  list.filter((p) => p.status === 'Pending').map((p) => ({ ...p, missionId })));

const planReview = (mission) => data.plan_reviews?.[mission.id];
const planPending = (mission) => Boolean(data.plans?.[mission.id] && !planReview(mission)?.decision);

function missionState(mission) {
  if (mission.status === 'Completed') return { label: 'Complete', tone: 'done' };
  if (mission.status === 'Cancelled') return { label: 'Cancelled', tone: 'muted' };
  if (planReview(mission)?.decision === 'Approved') return { label: 'Plan approved', tone: 'done' };
  if (planReview(mission)?.decision === 'Changes requested') return { label: 'Changes requested', tone: 'wait' };
  if (planPending(mission)) return { label: 'Plan ready for review', tone: 'review' };
  return { label: 'Waiting for a plan', tone: 'wait' };
}

// Things that need the CEO, most important first. Only states the backend records.
function waitingItems() {
  const items = [];
  const drafts = allPendingDrafts();
  if (drafts.length) items.push({ room: 'meeting', text: drafts.length + (drafts.length === 1 ? ' draft needs' : ' drafts need') + ' your decision',
    detail: 'Recipe refresh proposals with Search Console evidence', href: '#room/meeting', cta: 'Review drafts' });
  for (const mission of data.missions.filter((m) => m.status === 'Open')) {
    const room = mission.department_id;
    if (planPending(mission)) items.push({ room, text: 'Alex’s plan is ready: ' + mission.title,
      detail: departmentName(room), href: '#room/' + room + '/mission/' + mission.id, cta: 'Review plan' });
    else if (planReview(mission)?.decision === 'Changes requested') items.push({ room, text: 'Needs a revised plan: ' + mission.title,
      detail: departmentName(room), href: '#room/' + room + '/mission/' + mission.id, cta: 'Open mission' });
    else if (!data.plans?.[mission.id]) items.push({ room, text: 'Needs a plan: ' + mission.title, detail: departmentName(room),
      href: '#room/' + room + '/mission/' + mission.id, cta: 'Ask Alex to plan' });
  }
  return items;
}

function roomCounts(roomId) {
  if (roomId === 'meeting') return { waiting: allPendingDrafts().length, open: 0 };
  if (roomId === 'ceo') return { waiting: 0, open: data.missions.filter((m) => m.status === 'Open').length };
  const missions = data.missions.filter((m) => m.department_id === roomId);
  const waiting = waitingItems().filter((item) => item.room === roomId).length
    + missions.reduce((sum, m) => sum + pendingDrafts(m.id).length, 0);
  return { waiting, open: missions.filter((m) => m.status === 'Open').length };
}

// ---------- Routing ----------
function currentRoute() {
  let hash = decodeURIComponent(location.hash.slice(1));
  if (LEGACY[hash]) hash = LEGACY[hash];
  if (!hash) hash = 'office';
  return hash;
}

function normaliseLegacyHash() {
  const raw = location.hash.slice(1);
  if (LEGACY[raw]) {
    history.replaceState(null, '', '#' + LEGACY[raw]);
    notice('That link was from an older HQ. You are on the current version.');
  }
}

function render(focus = true) {
  if (!data) return;
  const route = currentRoute();
  const [section, roomId, kind, itemId] = route.split('/');
  let view;
  let active = section;
  if (section === 'room' && roomId === 'meeting') { view = meetingRoom(); active = 'meeting'; }
  else if (section === 'room' && roomId === 'ceo') { view = ceoOffice(); active = 'ceo'; }
  else if (section === 'room' && ROOMS.some((r) => r.id === roomId)) { view = departmentRoom(roomId, kind === 'mission' ? itemId : null); active = 'office'; }
  else if (section === 'team') view = teamView();
  else {
    if (section !== 'office') { history.replaceState(null, '', '#office'); notice('That page no longer exists. Here is the office.'); }
    view = office(); active = 'office';
  }
  $('app').replaceChildren(view);
  for (const link of document.querySelectorAll('[data-route]')) {
    if (link.dataset.route === active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  updateWaitingCounts();
  if (focus) {
    const target = kind === 'mission' && itemId ? document.getElementById('mission-' + itemId) : $('app').querySelector('h1');
    if (target) {
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      if (target.tagName === 'H1') window.scrollTo(0, 0); else target.scrollIntoView({ block: 'start' });
    }
  }
}

function updateWaitingCounts() {
  const count = allPendingDrafts().length + waitingItems().filter((item) => item.room !== 'meeting').length;
  for (const id of ['nav-waiting', 'bottom-waiting']) { $(id).textContent = count; $(id).hidden = !count; }
}

// ---------- Views ----------
function header(title, subtitle, back = true) {
  return el('header', { class: 'view-head' },
    back ? el('a', { class: 'back', href: '#office', text: '← Office' }) : null,
    el('h1', { text: title }), subtitle ? el('p', { class: 'muted', text: subtitle }) : null);
}

function avatar(emp, small = false) {
  if (!emp) return null;
  return el('span', { class: 'avatar' + (small ? ' sm' : '') + (emp.paused ? ' paused' : ''), title: emp.name + ' · ' + emp.role, 'aria-hidden': 'true' }, emp.name[0]);
}

function office() {
  const items = waitingItems();
  const first = items[0];
  const hero = el('section', { class: 'next panel' + (first ? ' has-work' : '') , 'aria-labelledby': 'next-title' },
    el('p', { class: 'label', text: first ? 'Waiting for you' : 'All clear' }),
    el('h2', { id: 'next-title', text: first ? first.text : 'Nothing needs your decision right now.' }),
    el('p', { class: 'muted', text: first ? first.detail : 'Give Alex a new mission to get the team moving.' }),
    el('div', { class: 'actions' },
      first ? el('a', { class: 'button', href: first.href, text: first.cta }) : el('a', { class: 'button', href: '#room/ceo', text: 'Give Alex a mission' }),
      items.length > 1 ? el('a', { class: 'button quiet', href: '#waiting-list', text: 'See all ' + items.length }) : null));

  const floor = el('div', { class: 'floor', role: 'list', 'aria-label': 'Office rooms' });
  for (const room of ROOMS) floor.append(roomTile(room));

  const list = el('section', { id: 'waiting-list', class: 'panel', 'aria-labelledby': 'waiting-title' },
    el('h2', { id: 'waiting-title', text: 'Waiting for you' }),
    items.length ? el('ul', { class: 'waitlist' }, items.map((item) => el('li', {},
      el('span', {}, el('strong', { text: item.text }), el('small', { class: 'muted', text: ' · ' + item.detail })),
      el('a', { class: 'button sm', href: item.href, text: item.cta }))))
      : el('p', { class: 'muted', text: 'Nothing is waiting. Completed work and decisions appear in Alex’s office.' }));

  return el('div', { class: 'view' },
    el('header', { class: 'view-head office-head' }, el('h1', { text: 'Your agency office' }),
      el('p', { class: 'muted', text: 'Click a room to see what that team is working on and what it needs from you.' })),
    hero, floor, list, allowanceLine());
}

function roomTile(room) {
  const dept = data.departments.find((d) => d.id === room.id);
  const planned = dept?.stage === 'Planned';
  const { waiting, open } = roomCounts(room.id);
  const desks = el('span', { class: 'desks', 'aria-hidden': 'true' });
  const team = room.team.map(employee).filter(Boolean);
  for (let i = 0; i < Math.max(2, team.length); i += 1)
    desks.append(el('span', { class: 'desk' }, el('i', { class: 'screen' }), team[i] ? avatar(team[i], true) : el('span', { class: 'chair' })));
  if (room.id === 'meeting') desks.replaceChildren(el('span', { class: 'table' }));
  const status = planned ? 'Planned' : room.id === 'meeting'
    ? (waiting ? waiting + ' to decide' : 'No drafts waiting')
    : (waiting ? waiting + ' need you' : open ? open + ' open' : 'Quiet');
  const label = room.name + '. ' + status + '. ' + (team.length ? 'Team: ' + team.map((t) => t.name).join(', ') + '.' : '');
  return el('a', { class: 'room ' + room.tone + (planned ? ' planned' : '') + (waiting ? ' alert' : ''), href: '#room/' + room.id,
    role: 'listitem', 'aria-label': label, 'data-room': room.id },
    el('span', { class: 'room-top' }, el('span', { class: 'icon', 'aria-hidden': 'true', text: room.icon }),
      waiting ? el('b', { class: 'badge', 'aria-hidden': 'true', text: String(waiting) }) : null),
    desks,
    el('strong', { class: 'room-name', text: room.name }),
    el('small', { class: 'room-status', text: status }));
}

function teamStrip(room) {
  const team = room.team.map(employee).filter(Boolean);
  if (!team.length) return el('p', { class: 'muted', text: 'No team contacts yet. Alex handles missions for this department.' });
  return el('ul', { class: 'team' }, team.map((emp) => el('li', {}, avatar(emp),
    el('span', {}, el('strong', { text: emp.name }), el('small', { class: 'muted', text: emp.role + (emp.paused ? ' · Paused' : '') })))));
}

function departmentRoom(roomId, focusMission) {
  const room = ROOMS.find((r) => r.id === roomId);
  const dept = data.departments.find((d) => d.id === roomId);
  const missions = data.missions.filter((m) => m.department_id === roomId);
  const open = missions.filter((m) => m.status === 'Open');
  const closed = missions.filter((m) => m.status !== 'Open');
  const drafts = missions.flatMap((m) => pendingDrafts(m.id));
  const needs = waitingItems().filter((item) => item.room === roomId);
  const view = el('div', { class: 'view room-view ' + room.tone },
    header(room.name, (dept?.stage === 'Planned' ? 'Planned department · ' : '') + room.purpose),
    el('div', { class: 'room-grid' },
      el('section', { class: 'panel', 'aria-labelledby': 'team-title' }, el('h2', { id: 'team-title', text: 'Team in this room' }), teamStrip(room)),
      el('section', { class: 'panel needs', 'aria-labelledby': 'needs-title' }, el('h2', { id: 'needs-title', text: 'Needs you' }),
        drafts.length ? el('p', {}, el('strong', { text: drafts.length + ' draft' + (drafts.length === 1 ? '' : 's') + ' to review. ' }),
          el('a', { href: '#room/meeting', text: 'Open the meeting room' })) : null,
        needs.length ? el('ul', { class: 'waitlist' }, needs.map((item) => el('li', {}, el('span', { text: item.text }), el('a', { class: 'button sm', href: item.href, text: item.cta }))))
          : !drafts.length ? el('p', { class: 'muted', text: 'Nothing waiting in this room.' }) : null)),
    roomId === 'youtube' ? youtubeProduction() : null,
    roomId === 'recipes' ? recipeMonitor() : null,
    roomId === 'recipes' && missions.length ? el('section', { class: 'panel', 'aria-labelledby': 'gsc-title' },
      el('h2', { id: 'gsc-title', text: 'Search Console evidence' }),
      el('p', { class: 'muted small', text: 'Latest 28 days already synced for: ' + missions[0].title }), evidenceToggle(missions[0])) : null,
    el('section', { class: 'panel', 'aria-labelledby': 'missions-title' },
      el('div', { class: 'section-head' }, el('h2', { id: 'missions-title', text: 'Missions' }), el('small', { class: 'muted', text: open.length + ' open · ' + closed.length + ' closed' })),
      open.length ? open.map((m) => missionCard(m, m.id === focusMission)) : el('p', { class: 'muted', text: 'No open missions in this room.' }),
      closed.length ? el('details', { class: 'closed' }, el('summary', { text: 'Closed missions (' + closed.length + ')' }), closed.map((m) => missionCard(m, m.id === focusMission))) : null),
    newMissionForm(roomId));
  if (focusMission) setTimeout(() => { const d = document.querySelector('#mission-' + CSS.escape(focusMission)); d?.closest('details')?.setAttribute('open', ''); }, 0);
  return view;
}

function missionCard(mission, expanded = false) {
  const state = missionState(mission);
  const plan = data.plans?.[mission.id];
  const drafts = pendingDrafts(mission.id);
  const card = el('article', { class: 'mission', id: 'mission-' + mission.id },
    el('div', { class: 'mission-head' }, el('h3', { text: mission.title }),
      el('span', { class: 'pill ' + state.tone, text: state.label }),
      drafts.length ? el('a', { class: 'pill review', href: '#room/meeting', text: drafts.length + ' draft' + (drafts.length === 1 ? '' : 's') + ' to review' }) : null),
    el('p', { class: 'muted small', text: departmentName(mission.department_id) + ' · ' + mission.priority + ' priority' + (mission.created_at ? ' · created ' + new Date(mission.created_at).toLocaleDateString() : '') }),
    el('p', { class: 'objective', text: mission.objective }));
  if (plan) {
    card.append(savedPlanDetails(mission, expanded || planPending(mission) && mission.status === 'Open'));
  }
  if (mission.department_id === 'recipes') card.append(evidenceToggle(mission));
  if (mission.status === 'Open') {
    const unavailable = data.execution_paused || !data.gemini_runs_remaining;
    const actions = el('div', { class: 'actions' },
      el('button', { type: 'button', class: plan ? 'quiet' : '', text: plan ? 'Redo rules-based plan' : 'Ask Alex to plan (free)',
        onclick: (e) => perform(e.currentTarget, async () => { await rpc('generate_plan', { id: mission.id }); await reload(); }, { working: 'Alex is planning…', success: 'Plan saved.' }) }),
      ['gemini', 'deepseek'].map((provider) => el('button', { type: 'button', class: 'quiet', disabled: unavailable || undefined,
        text: 'Draft with ' + (provider === 'gemini' ? 'Gemini' : 'DeepSeek'),
        onclick: (e) => openProvider(mission, provider, e.currentTarget) })),
      el('button', { type: 'button', class: 'quiet', text: 'Mark complete',
        onclick: (e) => perform(e.currentTarget, async () => { await rpc('close_mission', { id: mission.id, status: 'Completed' }); await reload(); }, { success: 'Mission completed.' }) }),
      el('button', { type: 'button', class: 'quiet danger', text: 'Cancel',
        onclick: (e) => perform(e.currentTarget, async () => { await rpc('close_mission', { id: mission.id, status: 'Cancelled' }); await reload(); }, { success: 'Mission cancelled.' }) }));
    card.append(actions);
    if (unavailable) card.append(el('p', { class: 'muted small', text: data.execution_paused ? 'Model runs are paused. The free rules-based planner still works.' : 'No model runs left. The free rules-based planner still works.' }));
  }
  return card;
}

function savedPlanDetails(mission, expanded) {
  const plan = data.plans[mission.id];
  return el('details', { class: 'plan', open: expanded || undefined },
    el('summary', { text: 'Alex’s saved plan · ' + plan.mode }),
    el('ol', {}, plan.assignments.map((a) => el('li', {}, el('strong', { text: a.owner }), el('p', { text: a.deliverable }),
      el('p', { class: 'muted small', text: 'Done when: ' + a.acceptance }),
      a.dependency ? el('p', { class: 'muted small', text: 'Depends on: ' + a.dependency }) : null))),
    plan.review ? el('p', { class: 'muted', text: plan.review }) : null,
    planDecisionControls(mission));
}

function planDecisionControls(mission) {
  const review = planReview(mission);
  const stateId = 'plan-decision-' + mission.id;
  if (review?.decision === 'Approved') return el('p', { id: stateId, tabindex: '-1', class: 'safety',
    text: 'Plan approved. The assignments are ready for manual follow-up. HQ has not started them.' });
  if (review?.decision === 'Changes requested') return el('div', { id: stateId, tabindex: '-1' },
    el('p', { class: 'safety', text: 'Changes requested. Generate a revised plan to bring it back for review.' }),
    el('p', { text: review.feedback }));
  if (mission.status !== 'Open' || !review?.revision) return null;
  const note = el('textarea', { maxlength: '1000', rows: '3', placeholder: 'What should change in this plan?' });
  const form = el('form', { hidden: true }, el('label', {}, 'Revision feedback (required)', note));
  const revise = el('button', { type: 'button', class: 'quiet', text: 'Request changes', 'aria-expanded': 'false' });
  const submit = el('button', { type: 'submit', text: 'Send feedback' });
  const save = (button, decision, feedback) => perform(button, async () => {
    try {
      await request('/rest/v1/rpc/hq_review_mission_plan', { mission: mission.id, revision: review.revision, decision, feedback });
    } catch (error) {
      if (token && /plan changed|already been reviewed|no longer open/i.test(error.message)) await reload().catch(() => {});
      throw error;
    }
    await reload();
    const target = document.getElementById(stateId) || document.getElementById('plan-review-heading');
    target?.focus();
  }, { working: 'Saving plan decision…', success: decision === 'Approved' ? 'Plan approved.' : 'Changes requested.' });
  form.append(el('div', { class: 'actions' }, submit));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!note.value.trim()) {
      notice('Tell Alex what should change before sending feedback.', true);
      note.focus();
      return;
    }
    save(submit, 'Changes requested', note.value.trim());
  });
  revise.addEventListener('click', () => {
    form.hidden = !form.hidden;
    revise.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) note.focus();
  });
  return el('div', { class: 'plan-decision' },
    el('p', { class: 'safety', text: 'Approval records your decision on this version. It does not start tasks or publish anything.' }),
    el('div', { class: 'actions' },
      el('button', { type: 'button', text: 'Approve plan', onclick: (e) => save(e.currentTarget, 'Approved', null) }), revise), form);
}

function evidenceToggle(mission) {
  const box = el('div', { class: 'evidence', hidden: true });
  const button = el('button', { type: 'button', class: 'quiet', 'aria-expanded': 'false', text: 'Show Search Console evidence' });
  button.addEventListener('click', () => perform(button, async () => {
    if (box.hidden && !box.childElementCount) renderEvidence(box, await request('/rest/v1/rpc/hq_recipe_refresh_evidence', { mission_id: mission.id }));
    box.hidden = !box.hidden;
    button.textContent = box.hidden ? 'Show Search Console evidence' : 'Hide Search Console evidence';
    button.setAttribute('aria-expanded', String(!box.hidden));
  }, { working: 'Loading evidence…' }));
  return el('div', {}, button, box);
}

function table(columns, rows) {
  return el('div', { class: 'scroll' }, el('table', {},
    el('thead', {}, el('tr', {}, columns.map((c) => el('th', { scope: 'col', text: c })))),
    el('tbody', {}, rows.map((r) => el('tr', {}, r.map((v) => el('td', {}, v)))))));
}

function renderEvidence(box, report) {
  const n = new Intl.NumberFormat();
  box.replaceChildren(
    el('h4', { text: 'Search Console · ' + report.start_date + ' to ' + report.end_date }),
    el('p', { class: 'muted small', text: 'Source: ' + report.source + '. Already-synced data; no model or WordPress calls.' }),
    report.candidates.length ? table(['Page', 'Site', 'Impr.', 'Clicks', 'CTR', 'Pos.', 'Days'], report.candidates.map((r) => [
      el('a', { href: r.page, target: '_blank', rel: 'noopener noreferrer', text: new URL(r.page).pathname }), r.domain,
      n.format(r.impressions), n.format(r.clicks), r.ctr_pct + '%', String(r.average_position), r.observed_days + '/28']))
      : el('p', { text: 'No pages met the review criteria in this window.' }),
    el('details', {}, el('summary', { text: 'Coverage and data limits' }),
      el('p', { class: 'muted small', text: 'Candidates: ≥50 impressions, CTR below 3%, position 3–20, ≥14 days of page data. The sync keeps a limited set of rows per day, so totals can be lower than Search Console. The newest two dates are skipped.' }),
      table(['Site', 'Days with rows', 'Last date'], report.coverage.map((r) => [r.domain, r.days_with_page_rows + '/28', r.last_observed_day || 'No rows']))));
}

function meetingRoom() {
  const pending = allPendingDrafts();
  const decided = Object.entries(proposals).flatMap(([missionId, list]) => list.filter((p) => p.status !== 'Pending').map((p) => ({ ...p, missionId })));
  return el('div', { class: 'view' },
    header('Meeting room', 'The approval desk. Each draft shows what would change, why, and the evidence behind it.'),
    el('p', { class: 'safety' }, el('strong', { text: 'What approval does: ' }),
      'it records your decision in HQ only. It does not publish to WordPress, spend money, message anyone, or use model runs.'),
    pending.length ? pending.map((p) => draftCard(p)) : el('section', { class: 'panel' }, el('h2', { text: 'No drafts waiting' }),
      el('p', { class: 'muted', text: 'When the team prepares new drafts they appear here.' })),
    decided.length ? el('details', { class: 'panel closed' }, el('summary', { text: 'Decided drafts (' + decided.length + ')' }), decided.map((p) => draftCard(p))) : null,
    el('section', { class: 'panel' }, el('h2', { id: 'plan-review-heading', tabindex: '-1', text: 'Plans waiting for review' }),
      (() => { const plans = data.missions.filter((m) => m.status === 'Open' && planPending(m));
        return plans.length ? plans.map((m) => el('article', { class: 'mission' },
          el('h3', { text: m.title }),
          el('a', { href: '#room/' + m.department_id + '/mission/' + m.id, text: 'Open mission' }),
          savedPlanDetails(m, true)))
          : el('p', { class: 'muted', text: 'No saved plans are waiting.' }); })()));
}

function draftCard(p) {
  const n = new Intl.NumberFormat();
  const ctr = p.impressions ? (100 * p.clicks / p.impressions).toFixed(2) + '%' : '—';
  const changes = [['Title', p.current_title, p.proposed_title]];
  if (p.proposed_description) changes.push(['Meta description', '(not stored in HQ)', p.proposed_description]);
  const card = el('article', { class: 'draft panel', id: 'draft-' + p.id },
    el('div', { class: 'mission-head' }, el('h2', {}, el('a', { href: p.page_url, target: '_blank', rel: 'noopener noreferrer', text: p.page_name })),
      el('span', { class: 'pill ' + (p.status === 'Pending' ? 'review' : p.status === 'Approved' ? 'done' : 'muted'), text: p.status })),
    el('h3', { text: 'What changes' }),
    table(['Field', 'Now', 'Proposed'], changes.filter((c) => c[2]).map(([f, a, b]) => [f, a || '—', el('mark', { text: b })])),
    el('h3', { text: 'Why' }), el('p', { text: p.editorial_note }),
    el('h3', { text: 'Evidence' }),
    el('p', { class: 'muted', text: p.evidence_start + ' to ' + p.evidence_end + ' · ' + n.format(p.impressions) + ' impressions · ' + n.format(p.clicks) + ' clicks · ' + ctr + ' CTR · ' + p.observed_days + '/28 days observed' }));
  if (p.status === 'Pending') card.append(el('div', { class: 'actions' },
    [['Approve draft', 'Approved', ''], ['Reject draft', 'Rejected', 'quiet']].map(([label, decision, cls]) => el('button', { type: 'button', class: cls, text: label,
      onclick: (e) => perform(e.currentTarget, async () => {
        proposals[p.missionId] = await request('/rest/v1/rpc/hq_recipe_proposals', { mission: p.missionId, proposal: p.id, decision });
        render(false);
        ($('app').querySelector('.draft .actions button') || $('app').querySelector('h1'))?.focus();
      }, { working: 'Saving decision…', success: decision + '. Recorded in HQ only — nothing was published.' }) }))));
  return card;
}

function ceoOffice() {
  const room = ROOMS[0];
  const groups = [['Waiting for a plan', 'wait'], ['Plan ready for review', 'review'], ['Plan approved', 'done'], ['Changes requested', 'wait'], ['Complete', 'done'], ['Cancelled', 'muted']];
  const byState = (label) => data.missions.filter((m) => missionState(m).label === label);
  return el('div', { class: 'view room-view sand' },
    header('Alex’s office', 'Give Alex a mission. He turns it into a plan you can review.'),
    el('div', { class: 'room-grid' },
      el('section', { class: 'panel' }, el('h2', { text: 'Alex · General Manager' }), teamStrip(room), allowanceLine()),
      newMissionForm(null)),
    el('section', { class: 'panel', 'aria-labelledby': 'pipe-title' }, el('h2', { id: 'pipe-title', text: 'All missions' }),
      el('div', { class: 'pipeline' }, groups.map(([label, tone]) => el('div', { class: 'stage' },
        el('span', { class: 'pill ' + tone, text: label }), el('strong', { text: String(byState(label).length) })))),
      data.missions.length ? data.missions.map((m) => el('div', { class: 'mission-link' },
        el('a', { href: '#room/' + m.department_id + '/mission/' + m.id, text: m.title }),
        el('small', { class: 'muted', text: departmentName(m.department_id) }), el('span', { class: 'pill ' + missionState(m).tone, text: missionState(m).label })))
        : el('p', { class: 'muted', text: 'No missions yet.' })),
    el('section', { class: 'panel' }, el('h2', { text: 'Recent activity' }),
      data.activity?.length ? el('ul', { class: 'activity' }, data.activity.slice(0, 15).map((a) => el('li', {},
        el('span', { text: ACTIVITY[a.action] || a.action }), el('small', { class: 'muted', text: new Date(a.created_at).toLocaleString() }))))
        : el('p', { class: 'muted', text: 'No activity yet.' })));
}

function allowanceLine() {
  const runs = data.gemini_runs_remaining ?? 0;
  const select = el('select', { 'aria-label': 'Requested model run allowance' },
    [0,1,2,3,4,5].map((n) => el('option', { value: String(n), selected: n === Math.min(runs,5) || undefined, text: String(n) })));
  const save = el('button', { type: 'button', class: 'quiet', text: 'Set model allowance', disabled: data.execution_paused || undefined });
  save.addEventListener('click', () => {
    if (!window.confirm('Allow up to ' + select.value + ' manual Gemini or DeepSeek attempts from existing provider credits?')) return;
    perform(save, async () => {
      const granted = await request('/rest/v1/rpc/hq_set_model_allowance', { attempts: Number(select.value) });
      await reload();
      return granted;
    }, { success: 'Model allowance updated. HQ limits requests to five attempts per rolling 24 hours.' });
  });
  return el('section', { class: 'panel' },
    el('p', { class: 'muted small allowance' }, data.execution_paused ? 'Model runs paused. ' : runs + ' approved model run' + (runs === 1 ? '' : 's') + ' left (Gemini/DeepSeek). ',
      'The rules-based planner is free.'),
    el('div', { class: 'actions' }, el('label', {}, 'Manual model runs', select), save));
}

async function youtubeRequest(body) {
  const response = await fetch('https://pojvaicmeighnpxaixwa.supabase.co/functions/v1/hq-youtube-studio', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(18000),
  });
  const output = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(output.message || 'YouTube Control could not be reached.');
  return output;
}

function recipeMonitor() {
  const out = el('div', { 'aria-live': 'polite' });
  const open = el('button', { type: 'button', class: 'quiet', text: 'Load site monitoring' });
  const link = el('a', { href: 'https://arifabdelilah1-crypto.github.io/reseau-de-control/', target: '_blank',
    rel: 'noopener noreferrer', text: 'Open Réseau de Control' });
  const number = (value) => value == null ? 'No rows' : new Intl.NumberFormat().format(value);
  open.addEventListener('click', () => perform(open, async () => {
    const report = await request('/rest/v1/rpc/hq_recipe_site_monitor', {});
    out.replaceChildren(
      el('p', { class: 'muted', text: report.start_date + ' to ' + report.end_date + ' · Compared with ' + report.previous_start + ' to ' + report.previous_end }),
      el('h3', { text: 'Emma · Site monitoring' }),
      table(['Recipe site','Search clicks','Prior clicks','Impressions','Search days (current / prior)','GA4 sessions','GA4 days','Indexed articles'],
        report.sites.map((s) => [el('a', { href: 'https://' + s.domain + '/', target: '_blank', rel: 'noopener noreferrer', text: s.domain }),
          number(s.clicks),number(s.prior_clicks),number(s.impressions),s.search_days+' / '+s.prior_search_days,
          number(s.sessions),String(s.analytics_days),number(s.indexed)])),
      el('p', { class: 'muted small', text: 'Coverage is days with synced rows out of 28. Indexed articles are the last recorded PASS verdicts, from a separate snapshot.' }),
      el('h3', { text: 'Nora · Referral sources' }),
      report.referrals.length ? table(['Recipe site','Referral source','Sessions'],
        report.referrals.map((r) => [r.domain,r.source,number(r.sessions)]))
        : el('p', { text: 'No synced referral rows for this window.' }),
      el('p', { class: 'muted small', text: 'Referral sessions show traffic from a source. Verify individual backlinks before treating them as earned links.' }),
      el('h3', { text: 'Lina · Title and description research' }),
      el('p', { text: 'Open the Search Console evidence on a recipe mission, then visit the shortlisted pages to compare their live metadata.' }));
  }, { working: 'Reading synced site reports…' }));
  return el('section', { class: 'panel' }, el('h2', { text: 'Réseau de Control · read-only data' }),
    el('div', { class: 'actions' }, open, link), out);
}

function youtubeOrderProgress(order) {
  if (order.publish_status === 'published') return 'Published on YouTube';
  if (order.publish_status === 'scheduled') return 'Scheduled on YouTube' +
    (order.slot_at ? ' · ' + new Date(order.slot_at).toLocaleString() : '');
  if (['queued','uploading'].includes(order.publish_status)) return 'YouTube scheduling in progress';
  if (order.publish_status === 'failed') return 'YouTube scheduling failed · review in YouTube Control';
  if (order.render_status === 'review') return 'Quality review needed' +
    (order.failed_checks ? ' · ' + order.failed_checks + ' failed checks' : '');
  if (order.render_status === 'ready') return order.publish === 'next'
    ? 'Render ready · waiting for YouTube scheduling' : 'Render ready · publish in YouTube Control after review';
  if (order.render_status === 'failed' || order.order_status === 'cancelled') return 'Stopped · review in YouTube Control';
  if (order.order_status === 'started') return 'Production started';
  return 'Approved · waiting for production';
}

function youtubeIdeaBoard(channel, region) {
  const auto = channel.youtube_only;
  const refresh = el('button', { type: 'button', class: 'quiet', text: 'Refresh progress' });
  const board = el('div', { 'aria-live': 'polite' });
  region.replaceChildren(refresh, board);
  const load = async () => {
    const { ideas, orders, pending } = await youtubeRequest({ action: 'ideas', channel: channel.id });
    const production = orders.map((order) => el('li', {}, el('strong', { text: order.title }),
      el('p', { class: 'muted small', text: youtubeOrderProgress(order) })));
    const candidates = ideas.map((idea) => {
      const approve = el('button', { type: 'button',
        text: auto ? 'Approve idea and auto-schedule' : 'Approve idea for production',
        disabled: data.execution_paused || pending > 0 || undefined });
      // Keep the same request ID if a network failure leaves the result uncertain.
      const requestId = crypto.randomUUID();
      approve.addEventListener('click', () => {
        const mode = auto ? 'If the video passes production checks, it can be scheduled on YouTube.'
          : 'It will wait for publishing review.';
        if (!window.confirm('Approve “' + idea.title + '” for ' + channel.title + '? Production may use existing model credits. ' + mode)) return;
        perform(approve, async () => {
          await youtubeRequest({ action: 'approve_idea', channel: channel.id, idea: idea.id,
            request_id: requestId, confirmed: true, automatic: auto });
          await load();
        }, { working: 'Sending the approved idea to production…', success: 'Idea approved and queued.' });
      });
      return el('article', { class: 'mission' }, el('h4', { text: idea.title }),
        idea.notes ? el('p', { class: 'muted', text: idea.notes }) : null, approve);
    });
    board.replaceChildren(el('h3', { text: 'Ideas to validate' }),
      el('p', { class: 'muted small', text: auto
        ? 'Passing videos can be scheduled in the next YouTube slot.' : 'This channel needs manual publishing review.' }),
      ...(candidates.length ? candidates : [el('p', { text: 'No unused saved ideas for this channel.' })]),
      el('h3', { text: 'Approved ideas in production' }),
      production.length ? el('ul', {}, production) : el('p', { text: 'No ideas approved in HQ yet.' }));
  };
  refresh.addEventListener('click', () => perform(refresh, load, { working: 'Checking production progress…' }));
  return load();
}

function youtubeProduction() {
  const output = el('div', { 'aria-live': 'polite' });
  const link = el('a', { href: 'https://arifabdelilah1-crypto.github.io/youtube-control/#/stats',
    target: '_blank', rel: 'noopener noreferrer', text: 'Open YouTube Control' });
  const load = el('button', { type: 'button', class: 'quiet', text: 'Load channels' });
  const show = async () => {
    const channels = await youtubeRequest({ action: 'channels' });
    if (!channels.length) { output.replaceChildren(el('p', { text: 'No channels found.' })); return; }
    output.replaceChildren(...channels.map((channel) => {
      const connected = channel.connected && channel.token_ready;
      const status = !connected ? 'Disconnected' : channel.youtube_only ? 'YouTube-only scheduling available'
        : channel.schedule_enabled ? 'Manual publishing review · other destinations or incomplete schedule' : 'Manual publishing review · schedule disabled';
      const row = el('article', { class: 'mission' }, el('h3', { text: channel.title }),
        el('p', { class: 'muted small', text: status + (channel.timezone ? ' · ' + channel.timezone : '') + ' · ' + channel.pending + ' queued' }));
      if (!connected) return row;
      const region = el('section', { hidden: true });
      const ideas = el('button', { type: 'button', class: 'quiet', text: 'Review ideas', 'aria-expanded': 'false' });
      ideas.addEventListener('click', () => perform(ideas, async () => {
        if (region.hidden) await youtubeIdeaBoard(channel, region);
        region.hidden = !region.hidden;
        ideas.setAttribute('aria-expanded', String(!region.hidden));
        ideas.textContent = region.hidden ? 'Review ideas' : 'Hide ideas';
      }));
      row.append(ideas, region);
      return row;
    }));
  };
  load.addEventListener('click', () => perform(load, show, { working: 'Checking YouTube channels…' }));
  return el('section', { class: 'panel' }, el('h2', { text: 'YouTube production' }),
    el('p', { class: 'muted', text: 'Approve a saved idea for a channel. YouTube Control handles production and automated checks. HQ limits approvals to three per 24 hours and one per channel.' }),
    el('div', { class: 'actions' }, load, link), output);
}

function newMissionForm(fixedDepartment) {
  const dept = fixedDepartment && data.departments.find((d) => d.id === fixedDepartment);
  const form = el('form', { class: 'panel mission-form', 'aria-labelledby': 'new-title' },
    el('h2', { id: 'new-title', text: dept ? 'New mission for ' + dept.name : 'Give Alex a new mission' }),
    el('label', {}, 'What do you want achieved?', el('input', { name: 'title', maxlength: '120', required: true, placeholder: 'e.g. Get 10 new Digitech leads this month' })),
    el('label', {}, 'Details and success criteria', el('textarea', { name: 'objective', maxlength: '4000', required: true, rows: '3' })),
    el('div', { class: 'columns' },
      dept ? el('input', { type: 'hidden', name: 'department_id', value: dept.id })
        : el('label', {}, 'Department', el('select', { name: 'department_id', required: true }, data.departments.map((d) => el('option', { value: d.id, text: d.name + (d.stage === 'Planned' ? ' (planned)' : '') })))),
      el('label', {}, 'Priority', el('select', { name: 'priority' }, ['Normal', 'High', 'Urgent'].map((p) => el('option', { text: p }))))),
    el('button', { type: 'submit', text: 'Create mission' }),
    el('p', { class: 'muted small', text: 'New missions start as “Waiting for a plan”. Nothing is executed or published.' }));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    perform(event.submitter, async () => {
      await rpc('create_mission', values);
      await reload(false);
      location.hash = '#room/' + values.department_id;
    }, { working: 'Creating mission…', success: 'Mission created in ' + departmentName(values.department_id) + '.' });
  });
  return form;
}

function teamView() {
  return el('div', { class: 'view' },
    header('Team', 'Each employee’s instructions are used when Alex drafts plans.'),
    el('div', { class: 'cards' }, data.employees.map((emp) => {
      const input = el('textarea', { maxlength: '4000', rows: '6' });
      input.value = emp.instructions || '';
      const rooms = ROOMS.filter((r) => r.team.includes(emp.id)).map((r) => r.name).join(', ');
      const save = (paused) => async () => {
        if (!input.value.trim()) throw new Error('Enter employee instructions.');
        await rpc('update_employee', { id: emp.id, instructions: input.value, paused });
        await reload(false);
      };
      return el('article', { class: 'panel' },
        el('div', { class: 'team-head' }, avatar(emp), el('div', {}, el('h2', { text: emp.name }), el('p', { class: 'muted small', text: emp.role + ' · ' + (emp.paused ? 'Paused' : 'Available') }))),
        rooms ? el('p', { class: 'muted small', text: 'Contact in: ' + rooms }) : null,
        el('label', {}, 'Instructions', input),
        el('div', { class: 'actions' },
          el('button', { type: 'button', text: 'Save', onclick: (e) => perform(e.currentTarget, save(emp.paused), { success: 'Saved.' }) }),
          el('button', { type: 'button', class: 'quiet', text: emp.paused ? 'Resume' : 'Pause', onclick: (e) => perform(e.currentTarget, save(!emp.paused), { success: 'Saved.' }) })));
    })));
}

// ---------- Provider dialog ----------
function openProvider(mission, provider, button) {
  if (busy) return;
  const label = provider === 'gemini' ? 'Gemini' : 'DeepSeek';
  pendingProvider = { mission, provider, label, button };
  $('provider-title').textContent = 'Draft with ' + label;
  $('provider-name').textContent = label;
  $('provider-mission').textContent = mission.title;
  $('provider-dialog').returnValue = '';
  $('provider-dialog').showModal();
}
$('provider-dialog').addEventListener('close', () => {
  const sel = pendingProvider;
  pendingProvider = undefined;
  if (!sel || $('provider-dialog').returnValue !== 'approve') return;
  perform(sel.button, async () => {
    try { await request('/functions/v1/hq-alex-plan', { missionId: sel.mission.id, provider: sel.provider, approve: true, nonSensitive: true }); }
    finally { if (token) await reload(false).catch(() => {}); }
    location.hash = '#room/' + sel.mission.department_id + '/mission/' + sel.mission.id;
  }, { working: 'Alex is drafting with ' + sel.label + '…', success: sel.label + ' plan saved.' });
});

// ---------- Session ----------
async function reload(focus = false) { await load(); render(focus); }

function signOut() {
  token = ''; data = undefined; proposals = {};
  $('app').hidden = true; $('app').replaceChildren();
  $('signin').hidden = false; $('logout').hidden = true; $('topnav').hidden = true; $('bottomnav').hidden = true;
  document.body.classList.remove('signed-in');
}

$('login').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  perform(event.submitter, async () => {
    const credentials = Object.fromEntries(new FormData(form));
    form.elements.password.value = '';
    const session = await request('/auth/v1/token?grant_type=password', credentials);
    token = session.access_token;
    try { await load(); } catch (error) { signOut(); throw error; }
    form.reset();
    $('signin').hidden = true; $('app').hidden = false; $('logout').hidden = false; $('topnav').hidden = false; $('bottomnav').hidden = false;
    document.body.classList.add('signed-in');
    if (pendingRoute) { history.replaceState(null, '', '#' + pendingRoute); pendingRoute = ''; }
    render(true);
  }, { working: 'Signing in…' });
});

$('logout').addEventListener('click', () => perform($('logout'), async () => {
  try { await request('/auth/v1/logout?scope=local', {}); } finally { signOut(); }
}));

window.addEventListener('hashchange', () => {
  normaliseLegacyHash();
  if (data) render(true);
  else rememberRoute();
});

function rememberRoute() {
  const route = currentRoute();
  pendingRoute = route === 'office' ? '' : route;
  $('signin-route').hidden = !pendingRoute;
  $('signin-route').textContent = pendingRoute ? 'After sign-in you’ll go straight to the page you opened.' : '';
}

// ---------- Version check (stale tabs) ----------
async function checkVersion() {
  try {
    const response = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    const { version } = await response.json();
    if (version && version !== APP_VERSION) $('update-banner').hidden = false;
  } catch { /* offline: ignore */ }
}
$('reload').addEventListener('click', () => location.reload());
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
setInterval(checkVersion, 5 * 60 * 1000);

// ---------- Boot ----------
const root = document.documentElement;
root.dataset.theme = localStorage.getItem('hq-theme') || 'dark';
$('theme').addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('hq-theme', root.dataset.theme);
});
normaliseLegacyHash();
rememberRoute();
checkVersion();
