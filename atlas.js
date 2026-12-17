'use strict';

const data = window.ATLAS_DATA;
const $ = id => document.getElementById(id);
const viewport = $('viewport');
const stage = $('stage');
const layout = $('atlas-layout');
const panels = ['levels','layers','info'];
function mobilePanel(panel = '') {
  layout.dataset.panel = panel;
  for (const id of panels) $('mobile-' + id).setAttribute('aria-expanded', String(id === panel));
}
for (const id of panels) {
  $('mobile-' + id).addEventListener('click', () => mobilePanel(layout.dataset.panel === id ? '' : id));
}
const encounter = window.X10_ENCOUNTER;
const usesEncounterGrid = () => Boolean(encounter && level?.id === encounter.level && !level.image);
let level, image, selected, drag, arrivalFocus, pinch;
const touches = new Map();
const transitions = window.ATLAS_TRANSITIONS ?? {};
const levelsById = new Map(data.levels.map(item => [item.id, item]));
const currentTransitions = () => transitions[level?.id] ?? [];
function transitionLabel(point) {
  const title = levelsById.get(point.target)?.title;
  return title ? 'Переход → ' + title : 'Переход · направление не установлено';
}
let scale = 1, fitScale = 1, x = 0, y = 0;
const renderedPoints = new Map();
const anomalyData = window.ANOMALY_FIELDS ?? {};
const emptyAnomalies = {fields: [], stationary: [], dynamic: []};
const currentAnomalies = () => anomalyData[level?.id] ?? emptyAnomalies;
const fieldName = field => field.title ?? (field.certainty === 'assumed' ? 'Предполагаемое поле · ' + field.id : field.id);
const respawnLabels = {
  stalkers: 'Сталкеры', mutants: 'Мутанты', mixed: 'Сталкеры и мутанты', unknown: 'Не установлен'
};
const respawnKinds = Object.keys(respawnLabels);

function renderRespawnCounts() {
  $('respawn-filters').hidden = !level;
  if (!level) return;
const {fields, stationary, dynamic} = currentAnomalies();
  const assumed = fields.filter(field => field.certainty === 'assumed').length;
  $('count-anomalies').textContent = assumed ? (fields.length - assumed) + ' + ' + assumed + ' предв.' : String(fields.length);
  $('count-stationary').textContent = String(stationary.length);
  $('count-dynamic').textContent = String(dynamic.length);
  $('count-transitions').textContent = String(currentTransitions().length);
  for (const kind of respawnKinds) {
    $('count-' + kind).textContent = String(level.points.filter(point => (point.respawnType ?? 'unknown') === kind).length);
  }
}

function button(label, action) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  element.addEventListener('click', action);
  return element;
}

function renderLevelList() {
  const query = $('search').value.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е');
  const list = $('levels');
  list.replaceChildren();
  for (const item of data.levels) {
    const searchNames = item.id === 'y04_pole' ? [item.title, item.id, 'Поляна'] : [item.title, item.id];
    if (!searchNames.some(value => value.toLocaleLowerCase('ru').replaceAll('ё', 'е').includes(query))) continue;
    const entry = button(item.title, () => openMap(item));
    entry.setAttribute('aria-current', String(level === item));
    if (!item.area) {
      const note = document.createElement('small');
      note.textContent = 'Отдельная карта';
      entry.append(note);
    }
    list.append(entry);
  }
  if (!list.childElementCount) list.textContent = 'Локации не найдены.';
}

function updateTransform() {
  stage.style.transform = 'translate(' + x + 'px, ' + y + 'px) scale(' + scale + ')';
  stage.style.setProperty('--inverse', 1 / scale);
}

function fitMap() {
  if (!image) return;
  fitScale = Math.min(viewport.clientWidth / image.width, viewport.clientHeight / image.height);
  if (!fitScale) {
    stage.style.transform = '';
    stage.hidden = true;
    return;
  }
  stage.hidden = false;
  viewport.scrollLeft = 0;
  viewport.scrollTop = 0;
  scale = fitScale;
  x = (viewport.clientWidth - image.width * scale) / 2;
  y = (viewport.clientHeight - image.height * scale) / 2;
  if (arrivalFocus) {
    x = viewport.clientWidth / 2 - arrivalFocus.u * image.width * scale;
    y = viewport.clientHeight / 2 - arrivalFocus.v * image.height * scale;
  }
  updateTransform();
}

function zoom(factor, anchorX = viewport.clientWidth / 2, anchorY = viewport.clientHeight / 2) {
  if (!image) return;
  const next = Math.max(fitScale * .65, Math.min(Math.max(2, fitScale * data.global.maxZoom), scale * factor));
  x = anchorX - (anchorX - x) * next / scale;
  y = anchorY - (anchorY - y) * next / scale;
  scale = next;
  updateTransform();
}

function openMap(item, arrival = null) {
  mobilePanel();
  touches.clear();
  pinch = null;
  if (drag && viewport.hasPointerCapture?.(drag.id)) viewport.releasePointerCapture(drag.id);
  drag = null;
  viewport.classList.remove("dragging");
  viewport.scrollLeft = 0;
  viewport.scrollTop = 0;
  level = item;
  const grid = usesEncounterGrid();
  image = grid ? encounter.image : item ? item.image : data.global.image;
  if (grid && arrival) {
    $('x10-lower').checked = arrival.y < -15;
    $('x10-upper').checked = arrival.y >= -15;
  }
  arrivalFocus = grid && arrival ? encounter.normalize(arrival) : arrival;
  $('x10-controls').hidden = !grid;
  selected = null;
  $('map-title').textContent = item?.title ?? 'Глобальная карта';
  $('global').disabled = !item;
  $('show-smarts').disabled = !item;
  $('map-message').hidden = Boolean(image);
  $('map-message').textContent = item?.status === 'placeholder'
    ? 'В конфигурации указана заглушка map_nomap. Территории доступны в списке справа.'
    : 'В исходниках нет текстуры ' + (item?.texture ?? '') + '. Территории доступны в списке справа.';
  for (const id of ['plus', 'minus', 'fit']) $(id).disabled = !image;
  renderMap();
  fitMap();
  renderLevelList();
  renderTerritoryList();
  renderRespawnCounts();
  renderInfo();
  fitMap();
}

function renderMap() {
  stage.replaceChildren();
  renderedPoints.clear();
  if (!image) return;
  stage.style.width = image.width + 'px';
  stage.style.height = image.height + 'px';
  if (usesEncounterGrid()) {
    encounter.render(stage,selectPoint,() => selected?.npcId);
    if (!$('x10-technical').checked) return;
    if ($('show-smarts').checked) {
      for (const point of level.points) {
        const position = encounter.position(point,'smart');
        const kind = point.respawnType ?? 'unknown';
        if (position && $('respawn-' + kind)?.checked !== false) addMapPoint(point,'respawn-' + kind,position);
      }
    }
    if ($('show-transitions').checked) {
      for (const point of currentTransitions()) {
        const position = encounter.position(point,'transitions');
        if (position) addMapPoint(point,'transition-point',position,transitionLabel(point));
      }
      for (const point of Object.values(transitions).flat().filter(point=>point.target===level.id && point.arrival)) {
        const upper = $('x10-upper').checked;
        if ((point.arrival.y >= -15) !== upper) continue;
        const entry = {name:'Прибытие из «'+levelsById.get(point.level).title+'»',
          encounterFields:[['X / Y / Z',[point.arrival.x,point.arrival.y,point.arrival.z].join(' / ')],
            ['Источник','Подтверждённая точка прибытия · all.spawn · переход '+point.id]]};
        addMapPoint(entry,'transition-point',encounter.normalize(point.arrival),entry.name);
      }
    }
    if ($('show-stationary').checked) {
      for (const point of currentAnomalies().stationary) {
        const position = encounter.position(point,'anomalies');
        if (position) addMapPoint(point,'anomaly-color anomaly-point',position);
      }
    }
    return;
  }
  const picture = document.createElement('img');
  picture.alt = level?.title ?? 'Карта всей Зоны';
  picture.draggable = false;
  picture.addEventListener('load', () => {
    if (picture.parentNode === stage && !stage.style.transform) fitMap();
  });
  picture.addEventListener('error', () => {
    if (picture.parentNode !== stage) return;
    $('map-message').textContent = 'Не удалось открыть файл ' + picture.getAttribute('src') + '.';
    $('map-message').hidden = false;
  });
  stage.append(picture);
  picture.src = image.src;

  if (!level) {
    for (const item of data.levels) {
      if (!item.area) continue;
      const [left, top, right, bottom] = item.area;
      const area = button('', () => openMap(item));
      area.className = 'area';
      const label = document.createElement('span');
      label.textContent = item.title;
      area.append(label);
      Object.assign(area.style, {left: left * 100 + '%', top: top * 100 + '%',
        width: (right - left) * 100 + '%', height: (bottom - top) * 100 + '%'});
      stage.append(area);
    }
  } else {
    const {fields, stationary, dynamic} = currentAnomalies();
    if ($('show-anomalies').checked) renderFields(fields);
    if ($('show-stationary').checked) {
      for (const point of stationary) addMapPoint(point, 'anomaly-color anomaly-point');
    }
    if ($('show-dynamic').checked) {
      for (const point of dynamic) addMapPoint(point, 'anomaly-color anomaly-point dynamic-point');
    }
    if ($('show-transitions').checked) {
      for (const point of currentTransitions()) addMapPoint(point, 'transition-point', point, transitionLabel(point));
    }
    if ($('show-smarts').checked) {
      for (const point of level.points) {
        const kind = point.respawnType ?? 'unknown';
        if ($('respawn-' + kind)?.checked !== false) addMapPoint(point, 'respawn-' + kind);
      }
    }
  }
}

function renderFields(fields) {
  const ns = 'http://www.w3.org/2000/svg';
  const overlay = document.createElementNS(ns, 'svg');
  overlay.setAttribute('class', 'field-overlay');
  overlay.setAttribute('width', image.width);
  overlay.setAttribute('height', image.height);
  stage.append(overlay);
  const markerPositions = new Set();
  for (const field of fields) {
    if (field.polygon.length) {
      const area = document.createElementNS(ns, 'polygon');
      area.setAttribute('class', 'field-shape' + (field.certainty === 'assumed' ? ' assumed' : ''));
      area.setAttribute('points', field.polygon.map(([u, v]) => u * image.width + ',' + v * image.height).join(' '));
      area.setAttribute('vector-effect', 'non-scaling-stroke');
      area.setAttribute('role', 'button');
      area.setAttribute('tabindex', '0');
      area.setAttribute('aria-label', fieldName(field));
      area.setAttribute('aria-pressed', String(field === selected));
      const title = document.createElementNS(ns, 'title');
      title.textContent = fieldName(field);
      area.append(title);
      area.addEventListener('click', () => selectPoint(field));
      area.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectPoint(field);
        }
      });
      overlay.append(area);
      renderedPoints.set(field, area);
    } else if (field.anchor) {
      const position = field.anchor.u + ',' + field.anchor.v;
      if (markerPositions.has(position)) continue;
      markerPositions.add(position);
      addMapPoint(field, 'anomaly-color', field.anchor, fieldName(field));
    }
  }
}

function addMapPoint(point, colorClass, position = point, name = point.name) {
  if (!Number.isFinite(position.u) || !Number.isFinite(position.v)) return;
  const marker = button('', () => selectPoint(point));
  marker.className = 'smart ' + colorClass;
  marker.setAttribute('aria-pressed', String(point === selected));
  const label = document.createElement('span');
  label.textContent = name;
  marker.append(label);
  marker.style.left = position.u * image.width + 'px';
  marker.style.top = position.v * image.height + 'px';
  renderedPoints.set(point, marker);
  stage.append(marker);
}

function renderTerritoryList() {
  const x10List = $('x10-list');
  x10List.replaceChildren();
  $('x10-directory').hidden = !usesEncounterGrid();
  if (usesEncounterGrid()) encounter.list((label, action) => x10List.append(button(label, action)), selectPoint);
  const exits = currentTransitions();
  const exitList = $('transition-list');
  exitList.replaceChildren();
  $('transition-directory').hidden = !exits.length;
  $('transition-directory').open = Boolean(exits.length && !image);
  for (const point of exits) {
    const suffix = point.bounds === 'outside' ? ' · вне текстуры' : '';
    exitList.append(button(transitionLabel(point) + ' · #' + point.id + suffix, () => selectPoint(point)));
  }
  const anomalies = $('anomaly-list');
  anomalies.replaceChildren();
  const fields = currentAnomalies().fields;
  $('anomaly-directory').hidden = !fields.length;
  $('anomaly-directory').open = Boolean(fields.length && !image);
  for (const field of fields) {
    anomalies.append(button(fieldName(field), () => selectPoint(field)));
  }
  const list = $('territories');
  list.replaceChildren();
  $('directory').hidden = !level;
  $('directory').open = Boolean(level && !image);
  if (!level) return;
  for (const point of [...level.points].sort((a, b) => a.name.localeCompare(b.name))) {
    list.append(button(point.name, () => selectPoint(point)));
  }
}

function selectPoint(point) {
  if (window.matchMedia?.('(max-width: 760px)').matches) mobilePanel('info');
  const previousNpc = selected?.npcId;
  renderedPoints.get(selected)?.setAttribute('aria-pressed', 'false');
  selected = point;
  if (usesEncounterGrid() && $('x10-selected').checked && previousNpc !== point.npcId) renderMap();
  renderedPoints.get(point)?.setAttribute('aria-pressed', 'true');
  renderInfo();
}

function renderInfo() {
  $('travel').hidden = !selected?.target;
  $('info-title').textContent = (selected?.status ? transitionLabel(selected) : selected?.polygon ? fieldName(selected) : selected?.name) ?? level?.title ?? 'Зона';
  $('count').textContent = level
    ? 'Smart Terrain: ' + level.points.length + ' · Переходы: ' + currentTransitions().length
    : data.levels.length + ' локации · ' + data.levels.reduce((sum, item) => sum + item.points.length, 0) + ' Smart Terrain';
  $('info-message').textContent = !level ? 'Выберите локацию на карте или в списке.'
    : usesEncounterGrid() && !selected ? 'X/Z — вид сверху. Серые области — навигационная сетка, светлые линии — сечения коллизий.'
    : selected?.site ? 'Динамическая аномалия · состояние на момент экспорта. Активность не установлена.'
    : selected ? (selected.u < 0 || selected.u > 1 || selected.v < 0 || selected.v > 1 ? 'Точка находится за пределами текстуры по базовым границам.' : '')
    : 'Выберите территорию или аномальную зону.';
  $('alife').hidden = !level;
  const details = $('details');
  details.replaceChildren();
  const choices = $('x10-pair-choice');
  choices.replaceChildren();
  choices.hidden = !selected?.encounterChoices;
  for (const choice of selected?.encounterChoices ?? []) {
    choices.append(button(choice.label, () => {
      selectPoint({...choice.card, encounterChoices:selected.encounterChoices});
    }));
  }
  if (!selected) return;
  const fields = selected.encounterFields ?? (selected.status ? [
    ['Исходная локация', level.title],
    ['Целевая локация', levelsById.get(selected.target)?.title ?? 'Направление не установлено'],
    ['Уникальный ID', selected.id],
    ['Внутреннее игровое название', selected.name],
    ['X / Z', selected.x + ' / ' + selected.z],
    ['Достоверность направления', selected.status === 'spawn' ? 'Подтверждено в all.spawn'
      : selected.status === 'name' ? 'Установлено по внутреннему названию' : 'Направление не установлено'],
    ['Точка прибытия X / Z', selected.arrival ? selected.arrival.x + ' / ' + selected.arrival.z : null]
  ] : selected.polygon ? [
    ['Название', selected.title ?? 'Нет в конфигурации'],
    ['Внутренний ID', selected.id],
    ['Локация', level.title],
    ['Типы аномалий', selected.types.join(', ') || 'Нет сопоставленных аномалий'],
    ['Входящие объекты', selected.certainty === 'assumed' ? String(selected.memberIds.length)
      : selected.refs.length ? selected.memberIds.length + ' из ' + selected.refs.length + ' в конфигурации' : 'Список объектов отсутствует'],
    ['Источник определения', selected.provider + ' · ' + selected.source],
    ['Границы', selected.certainty === 'assumed' ? 'Предполагаемое поле, контур кластера'
      : selected.certainty === 'approximate' ? 'Приблизительный контур по координатам объектов LTX'
      : selected.anchor ? 'Доступна опорная точка, границы неизвестны' : 'Координаты и границы не установлены'],
    ['Классы и секции артефактов', selected.artefacts.join(', ')]
  ] : selected.source ? [
    ['Название', selected.name],
    ['Внутренний ID', selected.id],
    ['Локация', level.title],
    ['X', selected.x], ['Y', selected.y ?? 'Нет в экспорте'], ['Z', selected.z],
    ['Игровая секция', selected.section],
    ['Поле', selected.memberOf?.join(', ')],
    ['Динамическая точка', selected.site],
    ['Источник', selected.source]
  ] : [
    ['Название', selected.name], ['ID', selected.id], ['Локация', level.title],
    ['X / Z', selected.x + ' / ' + selected.z],
    ['U / V', selected.u == null || selected.v == null ? null : selected.u.toFixed(6) + ' / ' + selected.v.toFixed(6)],
    ['Максимальная вместимость', selected.capacity],
    ['Тип территории', selected.types.join(', ')],
    ['Тип респавна', respawnLabels[selected.respawnType ?? 'unknown']],
    ['Зомбированные сталкеры', selected.zombiedRespawn ? 'Есть шаблоны респавна' : null]
  ]);
  for (const [label, value] of fields) {
    if (value == null || value === '') continue;
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    details.append(term, description);
  }
}

viewport.addEventListener('wheel', event => {
  if (!image || !event.deltaY) return;
  event.preventDefault();
  const bounds = viewport.getBoundingClientRect();
  zoom(event.deltaY < 0 ? 1.18 : 1 / 1.18, event.clientX - bounds.left, event.clientY - bounds.top);
}, {passive: false});

viewport.addEventListener('pointerdown', event => {
  if (!image) return;
  if (event.pointerType === 'touch') {
    touches.set(event.pointerId, {x:event.clientX,y:event.clientY});
    if (touches.size > 1) {
      drag = null;
      pinch = touchCenter();
      for (const id of touches.keys()) viewport.setPointerCapture(id);
      viewport.classList.add('dragging');
      return;
    }
  }
  if (!event.isPrimary || event.button !== 0) return;
  drag = {id: event.pointerId, startX: event.clientX, startY: event.clientY, x, y, moving: false};
});

function touchCenter() {
  const [a,b] = touches.values();
  const bounds = viewport.getBoundingClientRect();
  return {x:(a.x+b.x)/2-bounds.left,y:(a.y+b.y)/2-bounds.top,distance:Math.hypot(a.x-b.x,a.y-b.y)};
}

viewport.addEventListener('pointermove', event => {
  if (touches.has(event.pointerId)) {
    touches.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if (pinch && touches.size > 1) {
      const current = touchCenter();
      if (pinch.distance > 0) zoom(current.distance/pinch.distance,pinch.x,pinch.y);
      x += current.x-pinch.x;
      y += current.y-pinch.y;
      pinch = current;
      updateTransform();
      return;
    }
  }
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.startX;
  const dy = event.clientY - drag.startY;
  if (!drag.moving) {
    if (Math.hypot(dx, dy) < 5) return;
    drag.moving = true;
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add('dragging');
  }
  x = drag.x + dx;
  y = drag.y + dy;
  updateTransform();
});

function endDrag(event) {
  touches.delete(event.pointerId);
  if (pinch) {
    if (touches.size > 1) { pinch = touchCenter(); return; }
    pinch = null;
    const remaining = touches.entries().next().value;
    if (remaining) {
      const [id, point] = remaining;
      drag = {id,startX:point.x,startY:point.y,x,y,moving:true};
      return;
    }
  } else if (drag?.id !== event.pointerId) return;
  drag = null;
  viewport.classList.remove('dragging');
}
window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);

viewport.addEventListener('keydown', event => {
  if (!image) return;
  switch (event.key) {
    case '+': case '=': zoom(1.3); break;
    case '-': zoom(1 / 1.3); break;
    case 'ArrowLeft': x += 45; break;
    case 'ArrowRight': x -= 45; break;
    case 'ArrowUp': y += 45; break;
    case 'ArrowDown': y -= 45; break;
    default: return;
  }
  event.preventDefault();
  updateTransform();
});

$('plus').addEventListener('click', () => zoom(1.3));
$('minus').addEventListener('click', () => zoom(1 / 1.3));
$('fit').addEventListener('click', () => {
  arrivalFocus = null;
  fitMap();
});
$('travel').addEventListener('click', () => {
  const destination = levelsById.get(selected?.target);
  if (destination) openMap(destination, selected.arrival);
});
$('global').addEventListener('click', () => openMap(null));
$('search').addEventListener('input', renderLevelList);
$('show-smarts').addEventListener('change', renderMap);
for (const kind of respawnKinds) $('respawn-' + kind).addEventListener('change', renderMap);
for (const id of ['show-anomalies', 'show-stationary', 'show-dynamic', 'show-transitions']) $(id).addEventListener('change', renderMap);
for (const id of ['x10-show','x10-lower','x10-upper','x10-patrol','x10-walk','x10-look','x10-gaze','x10-technical','x10-selected']) $(id).addEventListener('change', renderMap);
new ResizeObserver(fitMap).observe(viewport);
openMap(null);




