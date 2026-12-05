const rooms = [
  [null, 'CEO office', '◆', 'sand', ['Alex', 'Sarah', 'Daniel']],
  ['recipes', 'Recipe & SEO studio', '✿', 'sage', ['Emma', 'Daniel']],
  ['youtube', 'YouTube studio', '▶', 'clay', ['Adam', 'Daniel']],
  ['kdp', 'KDP studio', '▤', 'violet', ['Daniel']],
  ['affiliate', 'Affiliate office', '↗', 'amber', ['Emma', 'Sarah']],
  ['digitech', 'Digitech Maroc', '✦', 'blue', ['Adam', 'Emma']],
  ['etsy', 'Etsy studio', '✎', 'rose', []],
  ['beauty', 'Beauty e-commerce', '✧', 'teal', []],
];

let selectedRoom = null;

function element(tag, className, text) {
  const part = document.createElement(tag);
  if (className) part.className = className;
  if (text) part.textContent = text;
  return part;
}

export function renderOffice(root, data, openMissions) {
  const layout = element('div', 'office-layout');
  const floor = element('div', 'office-floor');
  floor.setAttribute('aria-label', 'Agency floor plan');
  const inspector = element('section', 'panel office-inspector');
  inspector.setAttribute('aria-live', 'polite');
  const departments = new Map(data.departments.map((item) => [item.id, item]));
  const open = data.missions.filter((mission) => mission.status === 'Open');
  const buttons = new Map();
  const hall = element('div', 'office-hall');
  const meeting = element('a', 'office-meeting');
  meeting.href = '#review';
  meeting.append(element('span', 'office-conference'), element('strong', '', 'Meeting room'),
    element('small', '', 'Review drafts'));
  hall.append(meeting, element('span', 'office-hall-label', 'Central hall'));

  function select(room) {
    const [id, name, , , team] = room;
    const department = departments.get(id);
    const missions = id ? open.filter((mission) => mission.department_id === id) : open;
    selectedRoom = id;
    for (const [roomId, button] of buttons) button.setAttribute('aria-pressed', String(roomId === id));
    const members = data.employees.filter((employee) => team.includes(employee.name));
    const contacts = element('div', 'office-contacts');
    for (const employee of members) {
      const person = element('div', 'office-contact');
      person.append(element('span', 'office-avatar', employee.name[0]),
        element('span', '', employee.name + ' · ' + employee.role + (employee.paused ? ' · Paused' : '')));
      contacts.append(person);
    }
    if (!members.length) contacts.append(element('p', '', 'No team contacts yet.'));
    const work = element('div', 'office-work');
    work.append(element('h3', '', 'Open work'));
    for (const mission of missions.slice(0, 3)) work.append(element('p', '', mission.title));
    if (!missions.length) work.append(element('p', '', 'No open missions.'));
    const actions = element('div', 'actions');
    const create = element('button', '', 'New mission');
    const view = element('button', 'quiet', 'View missions');
    create.type = view.type = 'button';
    create.addEventListener('click', () => openMissions(department, true));
    view.addEventListener('click', () => openMissions(department, false));
    actions.append(create, view);
    inspector.replaceChildren(element('p', 'label', department?.stage === 'Planned' ? 'Planned department' : 'Selected office'),
      element('h2', '', name), element('h3', '', 'Team contacts'), contacts, work, actions);
  }

  for (const room of rooms) {
    const [id, name, icon, color] = room;
    if (id && !departments.has(id)) continue;
    const button = element('button', 'office-room ' + color);
    button.type = 'button';
    const marker = element('span', 'office-symbol', icon);
    marker.setAttribute('aria-hidden', 'true');
    const furniture = element('span', 'office-furniture');
    furniture.setAttribute('aria-hidden', 'true');
    furniture.append(element('i', 'office-plant'), element('i', 'office-desk'),
      element('i', 'office-desk second'), element('i', 'office-cabinet'));
    const count = id ? open.filter((mission) => mission.department_id === id).length : open.length;
    const caption = departments.get(id)?.stage === 'Planned' ? 'Planned'
      : count ? count + (count === 1 ? ' open mission' : ' open missions') : 'No open missions';
    button.append(marker, furniture, element('strong', 'office-room-name', name),
      element('small', '', caption));
    button.addEventListener('click', () => select(room));
    buttons.set(id, button);
    floor.append(button);
  }
  floor.append(hall);
  layout.append(floor, inspector);
  root.replaceChildren(layout);
  select(rooms.find((room) => room[0] === selectedRoom) ?? rooms[0]);
}
