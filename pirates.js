const get = id => document.getElementById(id);
const cards = JSON.parse(get('card-data').textContent);
const cardIndex = new Map(cards.map(card => [card.id, card]));
const chapters = [...document.querySelectorAll('.chapter')];
const cardDialog = get('card-dialog');
const globalQuery = get('global-query');
const cardQuery = get('card-query');
const grid = get('card-grid');
const sheets = new Map();
let sequence = [];
let current = -1;
let requestId = 0;

function normalize(text) {
  return text.toLocaleLowerCase('ru').replaceAll('ё', 'е').replace(/\s+/g, ' ').trim();
}

function ranked(records, query, title, body) {
  const words = query.split(' ').filter(Boolean);
  return records.map(record => {
    const name = normalize(title(record));
    const text = name + ' ' + normalize(body(record));
    const score = words.every(word => text.includes(word)) ? (name.includes(query) ? 2 : 1) : 0;
    return {record, score};
  }).filter(item => item.score).sort((a,b) => b.score - a.score).map(item => item.record);
}

function createCard(card) {
  const li = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.card = card.id;
  const thumb = document.createElement('span');
  thumb.className = 'thumb';
  const image = document.createElement('img');
  image.alt = '';
  image.loading = 'lazy';
  image.decoding = 'async';
  image.src = 'deck' + Math.floor(card.thumb / 12) + '.webp';
  thumb.style.setProperty('--x', -(card.thumb % 3) * 100 + '%');
  thumb.style.setProperty('--y', -Math.floor(card.thumb % 12 / 3) * 100 + '%');
  thumb.append(image);
  const title = document.createElement('span');
  title.className = 'card-label';
  title.textContent = card.name;
  button.append(thumb, title);
  li.append(button);
  return li;
}

function resultButton(name, hint, handler) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  if (hint) {
    const small = document.createElement('small');
    small.textContent = hint;
    button.append(small);
  }
  button.addEventListener('click', handler);
  return button;
}

function setImageStatus(message) {
  get('image-status').textContent = message;
  get('image-status').hidden = !message;
}

function loadSheet(sheet) {
  if (!sheets.has(sheet)) {
    const data = fetch('cards-' + String(sheet).padStart(2,'0') + '.json').then(response => {
      if (!response.ok) throw new Error('Card art unavailable');
      return response.json();
    }).catch(error => {
      sheets.delete(sheet);
      throw error;
    });
    sheets.set(sheet,data);
  }
  return sheets.get(sheet);
}

function renderCardRule(card) {
  const target = get('detail-text');
  const label = document.createElement('strong'); label.textContent = 'Правила и взаимодействия';
  const tip = document.createElement('p'); tip.textContent = explanation(card);
  // Printed text is immutable and remains on the image and in the source data.
  // Avoid reprinting wording that is superseded by explicit interaction rules.
  const clarificationOnly = new Set(['Банкрот','Псих','Плут','Ден','Дефицит','Лана']);
  if (clarificationOnly.has(card.name)) target.replaceChildren(label, tip);
  else {
    const rule = document.createElement('p'); rule.textContent = card.text;
    target.replaceChildren(label, rule, tip);
  }
}

async function showCard() {
  const card = sequence[current];
  const token = ++requestId;
  const image = get('detail-image');
  get('detail-title').textContent = card.name;
  renderCardRule(card);
  image.alt = card.name;
  get('detail-text').hidden = !card.text;
  get('detail-position').textContent = `${current + 1} / ${sequence.length}`;
  get('prev-card').disabled = current === 0;
  get('next-card').disabled = current === sequence.length - 1;
  image.hidden = true;
  setImageStatus('Загружается карта…');
  cardDialog.scrollTop = 0;
  try {
    const data = await loadSheet(card.sheet);
    if (!data[card.id]) throw new Error('Card artwork missing');
    if (token !== requestId || !cardDialog.open) return;
    image.src = 'data:image/webp;base64,' + data[card.id];
    await image.decode();
    if (token !== requestId || !cardDialog.open) return;
    image.hidden = false;
    setImageStatus('');
  } catch {
    if (token === requestId) { setImageStatus('Изображение не загрузилось.'); renderCardRule(card); }
  }
}

function openCard(id, list) {
  sequence = list;
  current = sequence.findIndex(card => card.id === id);
  if (current < 0) return;
  if (!cardDialog.open) cardDialog.showModal();
  showCard();
}

function stepCard(step) {
  const next = current + step;
  if (next < 0 || next >= sequence.length) return;
  current = next;
  showCard();
}

get('prev-card').addEventListener('click',() => stepCard(-1));
get('next-card').addEventListener('click',() => stepCard(1));
cardDialog.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft') stepCard(-1);
  if (event.key === 'ArrowRight') stepCard(1);
});
cardDialog.addEventListener('close', () => { requestId++; });
for (const table of document.querySelectorAll('.chapter table')) {
  const wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  table.before(wrap);
  wrap.append(table);
  if (table.closest('#setup')) {
    table.classList.add('role-matrix');
    const headings = [...table.tHead.rows[0].cells].map(cell => cell.textContent);
    for (const row of table.tBodies[0].rows) {
      for (const cell of row.cells) cell.dataset.label = headings[cell.cellIndex];
    }
  }
}

// Use the rules table as the single source for the role counts.
const roster = get('setup').querySelector('table');
const guide = get('guide');
const scene = get('scene');
const menuToggle = get('toggleGuide');
const fan = (...names) => '<div class="fan">'+names.map(name =>
  '<img alt="" src="'+name+'-back.webp">').join('')+'</div>';
function showGuide() {
  
  const match = /^#step([1-7])(?:-(6|7|8|9|10))?$/.exec(location.hash);
  const active = !!match || ['', '#home','#top'].includes(location.hash);
  guide.hidden = !active;
  document.body.dataset.step = active ? (match?.[1] || '0') : '';
  if (!active) return;
  const step = Number(match?.[1] || 0);
  let players = Number(match?.[2] || 6);
  const link = n => '#step'+n+'-'+players;
  if (step === 1) rangePlayers = players;
  guide.dataset.step = step;
  get('progress').hidden = !step || step === 7;
  get('stepNumber').textContent = 'Шаг №'+step;
  get('previousStep').href = step > 1 ? link(step-1) : '#home';
  const next = get('continueStep');
  next.href = step === 7 ? '#turn' : link(step+1);
  next.textContent = step === 0 ? 'Подготовка к игре' : step === 7 ? 'Начать игру' : 'Продолжить';
  const roles = [...roster.tBodies[0].rows[players-6].cells].slice(1)
    .filter(cell => +cell.textContent)
    .map(cell => '<span>'+cell.dataset.label+' ×'+cell.textContent+'</span>').join('');
  const layout = (art,body,note) => '<div class="instruction">'+art+'<p>'+body+'</p></div><div class="note">'+note+'</div>';
  switch (step) {
    case 0: scene.innerHTML = '<h1>Как<br>начать<br>играть</h1>Руководство на 6 — 10 игроков'; break;
    case 1:
      scene.innerHTML = 'Выберите кол-во игроков<div class="counter"><button aria-label="Уменьшить">−</button><output aria-live="polite"></output><button aria-label="Увеличить">+</button></div>';
      const [minus,plus] = scene.querySelectorAll('button');
      function change(delta) {
        players = Math.min(10,Math.max(6,players+delta));
        rangePlayers = players;
        scene.querySelector('output').value = players;
        minus.disabled = players === 6;
        plus.disabled = players === 10;
        next.href = link(2);
        if (delta) history.replaceState(null,'',link(1));
      }
      minus.onclick = () => change(-1);
      plus.onclick = () => change(1);
      change(0);
      break;
    case 2: scene.innerHTML = '<p>Перемешайте эти роли и раздайте<br>каждому по одной взакрытую. Кэп сразу раскрывает роль.</p><div class="counts">'+roles+'</div>'; break;
    case 3: scene.innerHTML = `<p>Перемешайте колоду персонажей и раздайте ${players} карт — по одной взакрытую.</p>`; break;
    case 4: scene.innerHTML = layout(fan('role','hero'),'Каждый смотрит своего персонажа. От Кэпа по часовой стрелке каждый обязан ровно один раз предложить обязательный обмен персонажами любому другому игроку.','Обмен закрытый, новый владелец смотрит свою карту. Отказ невозможен; повторно выбирать игрока можно. Блефуйте, но не показывайте карты. Затем одновременно раскройте персонажей; роли остаются закрытыми, кроме Кэпа.'); break;
    case 5: scene.innerHTML = layout('<img class="ruby" src="health.webp" alt=""><h2>Здоровье</h2>','Возьмите столько кубиков здоровья,<br>сколько указано на карте персонажа.','Кэп независимо от числа игроков получает +2 к максимальному и начальному здоровью.'); break;
    case 6: scene.innerHTML = layout(fan('card','card','card'),'Перемешайте игровую колоду и раздайте каждому столько карт, сколько у него максимального здоровья с учётом бонуса Кэпа.','Минимальный лимит руки не влияет на раздачу. Оставшуюся колоду положите в центр стола лицом вниз.'); break;
    case 7: scene.innerHTML = '<h1>Погнали!</h1>Первым ходит Кэп. Далее ход передаётся по часовой стрелке.'; break;
  }
  scene.setAttribute('aria-label',step && step<7 ? 'Шаг '+step : next.textContent);
  window.scrollTo(0,0);
  scene.focus({preventScroll:true});
}

const tips = {
  "Перехват":"Можно сыграть даже при полном здоровье, в том числе чтобы сорвать спасение. Лечение перенаправляется до его применения; излишек сгорает, запреты на лечение сохраняются.",
  "Добивка":"Источник дополнительного урона — игрок, разыгравший Добивку. Если этот урон оказался последним перед окончательным устранением, он считается убийцей.",
  "Награда":"5 дополнительных карт получает только установленный живой убийца отмеченной цели, включая босса. Кэпа отмечать нельзя.",
  "Карнавал":"Отключает способности персонажей, но не ролей. После окончания способности возвращаются, кроме способности персонажа пробуждённого Психа.",
  "Шторм":"Только непосредственные соседи, независимо от Плота, Зума и Психа.",
  "Дефицит":"Уменьшает добор на 1, в том числе у босса.",
  "Сушняк":"Запрет лечения включает спасение от смерти.",
  "Плут":"Победа: Плут жив, Кэп, Воры и Юнги устранены. Живые Крот и непробуждённый Псих не мешают победе.",
  "Псих":"Пробуждается после полной цепочки, если погиб первым от любой причины и остались живые противники. HP = их число, рука — половина HP вверх. Способность персонажа отключена до конца партии. Прерывает текущий ход; после обязательного сброса живого активного игрока получает внеочередной ход. Обычная победа заморожена. Полные правила босса — в разделе «Роли и победа».",
  'Кракен':'Считайте только карты в руке. Оружие и эффекты на столе не входят в расчёт.',
  "Банкрот":"Сбрось руку и добери строго по текущему HP, без минимума 2. Если способность Ланы действует, она не сбрасывает руку и не добирает карты.",
  'Липа':'Покажи карту роли только тому, кто разыграл Липу. После проверки верни её на планшет лицом вниз.',
  "Воскрес":"Временно вернувшийся считается погибшим для всех условий победы; во время своего внеочередного хода учитывается в дистанции и бонусе дальности. Ход Психа имеет приоритет. Если партия завершилась до запланированного хода, он отменяется. Повторная смерть без наград.",
  "Казик":"Минимум двое; иначе верните ставки.",
  'Пир':'Следите за максимумом каждого персонажа. Кэп учитывает свои дополнительные 2 HP.',
  "Лана":"Чужие эффекты, включая общие, не могут принудительно сбросить, украсть или обменять карты её руки. Собственная оплата и лимит руки действуют. Банкрот не действует на неё целиком: ни сброса, ни добора. Карты на столе доступны для Отжима и Ущерба.",
  'Олег Кривой Компас':'Отложи две карты из руки до добора. Обмен не считается дополнительным добором для Хапка.',
  'Олег Златобородый':'Против БАХ Дена эта способность заменяет только один из двух ответов.',
  'Поля':'Оружие на столе подходит для этой способности. Карты в руке соперника недоступны.',
  'Стас':'Обычный добор в начале хода не запускает способность. Фарт и Клад дают дополнительный добор.',
  "Вика":"Раз за круг может восстановить другому игроку 1 HP за карту, в том числе при 0 HP или ниже в окне спасения. Для спасения нужно поднять HP до 1. Запреты лечения действуют.",
  'Саша':'Бери карту вслепую. Если у обидчика пустая рука, забирать с его планшета ничего нельзя.',
  "Бах":"Базовый лимит 1, у босса 2. Смена оружия или глобального события не обнуляет счётчик. Трещотка и Анархия снимают лимит.",
  'Мимо':'Сыграй до потери здоровья. Даже при 1 HP можно защититься. После получения урона отвечать МИМО поздно.',
  "Ром":"При отрицательном HP восстанови минимум до 1. Метка, Сушняк и запрет лечения босса действуют и при спасении.",
  'Отжим':'Назови карту на столе или тяни вслепую из руки. У Ланы можно забрать карту со стола, но её рука защищена.',
  'Ущерб':'На столе выбирай конкретную карту, из руки тяни случайную. Карта отправляется в сброс, а не в твою руку.',
  'Замес':'Первым отвечает соперник. Сброшенные в Замесе БАХ не тратят обычный лимит выстрелов в твой ход.',
  'Бунт':'Сброс БАХ в ответ не считается выстрелом. Оружие и расстояние между игроками здесь не важны.',
  'Залп':'Можно защититься картой МИМО до потери здоровья. Нычка срабатывает только против БАХ.',
  'Куш':'Если за столом осталось пятеро, открой пять карт. Первым выбираешь ты, дальше по часовой стрелке.',
  "Гулаг":"Щит или вспышка позволяют продолжить ход. Без метки пропусти способности, добор, действия и эффекты конца хода, но сбрось лишние карты до лимита руки (текущий HP, минимум 2). Если открыть карту нельзя, ход также пропускается.",
  "Нычка":"Одна проверка до МИМО. Щит или вспышка полностью отменяют БАХ; при провале против Дена нужны два ответа МИМО.",
  'Плот':'Если вы сидите рядом, для соседа расстояние до тебя станет 2. Для тебя расстояние до него останется 1.',
  'Зум':'Игрок на расстоянии 2 теперь для тебя на расстоянии 1. Расстояние до соседа остаётся равным 1.',
  "Бомба":"Передавай следующему живому без Бомбы; если подходящего получателя нет, сбрось.",
  'Метка':'Автоматически переходит первому получившему урон непосредственно от владельца и пережившему окно последствий. При массовом эффекте — по порядку целей. Если все погибли, остаётся у живого владельца; при дубликате сбрасывается.',
  'Спор':'Оба тайно выбирают 1–3 карты и одновременно вскрывают ставки. Можно обсуждать ставки, обещать передачу карт, блефовать и нарушать договорённости.',
  'Ва-банк':'Сама карта входит в минимум. Если в руке только Ва-банк и ещё одна карта, уже можно рискнуть. Щит, вспышка или невозможность открыть карту оставляют без добора.',
  'Рулетка':'Начинает тот, кто сыграл карту. Идите по часовой стрелке. Щит не останавливает игру. Открытые карты отложите до конца проверки.',
  'Мятеж':'Передавайте оружие одновременно. Если справа у соседа пусто, после обмена у тебя тоже не будет оружия.',
  "Отдача":"Можно ответить после урона до окончательного устранения, даже если HP уже 0 или ниже. Источник ответного урона — сыгравший Отдачу.",
  'Подстава':'После перенаправления источником урона остаётся первоначальный стрелявший. Право на защиту получает новая цель. Дождитесь её ответа, прежде чем снимать здоровье.',
  'Кидок':'Реагируй в момент выкладывания оружия. Уже лежащее на столе оружие так забрать нельзя.',
  'Саня':'Подходят и щит, и вспышка. Вскрытая карта уходит в сброс и не входит в три карты награды.',
  'Витас':'БАХ, Замес, Бунт и Залп считаются разборкой даже при отмене.',
  "Ден":"Олег Златобородый может заменить один ответ МИМО. Успех Нычки отменяет всю атаку.",
  'Кэп':'Открой роль сразу. Кэп получает +2 к максимальному и начальному HP при любом числе игроков. Например, персонаж с 4 HP начинает с 6 HP и 6 картами.',
  "Вор":"Установленный живой убийца Вора берёт три карты. При живом пробуждённом Психе обычная победа заморожена.",
  'Юнга':'Держи роль в тайне. Если Кэп непосредственно тебя убьёт, он потеряет карты с руки и со стола.',
  "Крот":"Выживи до конца и раздели победу основной стороны."
};
function explanation(card) {
  if (card.kind === 'hero') return (tips[card.name] ? tips[card.name] + ' ' : '') + 'У пробуждённого Психа способность персонажа отключена до конца партии; Карнавал временно отключает способности остальных персонажей.';
  if (tips[card.name]) return tips[card.name];
  if (card.kind === 'role') return 'Условия победы проверяются после полного разрешения действия; при живом боссе обычная победа заморожена.';
  const n = Number(card.id.split('-').pop());
  if (n >= 95 && n <= 101) return 'Заменяет предыдущее событие только при успешном розыгрыше. Заканчивается в начале следующего хода инициатора или при его смерти.';
  if (n >= 75 && n <= 82) return 'Если у тебя уже есть оружие, сбрось старое. Чтобы выстрелить, всё равно нужна карта БАХ.';
  if (n >= 108) return 'Можно сыграть в чужой ход. На одно исходное действие каждый игрок может дать только одну реакцию. Последняя реакция разрешается первой.';
  if (n === 59 || n === 61) return 'Этот добор считается дополнительным. Дай другим игрокам возможность применить Хапок или способность Стаса.';
  if (n === 87 || n === 89) return 'Оставь карту на столе, пока действует эффект. Две одноимённые карты на одного игрока выложить нельзя.';
  return 'После розыгрыша отправь карту в сброс. Если она открылась при проверке метки, её действие не срабатывает.';
}
const menu = get('guideMenu');
const main = document.querySelector('main');
let filtered = cards;
function findCards(query) {
  return query ? ranked(cards, query, c => c.name, c => c.aliases+' '+c.text+' '+explanation(c)+' '+c.category) : cards;
}
function catalog() {
  filtered = findCards(normalize(cardQuery.value));
  grid.replaceChildren(...filtered.map(createCard));
  get('catalog-count').textContent = filtered.length ? 'Карт найдено — '+filtered.length : 'Ничего не найдено. Попробуй другое название.';
}
function search() {
  const q = normalize(globalQuery.value);
  const results = get('results');
  results.replaceChildren();
  get('links').hidden = !!q;
  if (!q) return;
  const title = ch => ch.querySelector('h1').textContent;
  const hits = ranked(chapters,q,title,ch => ch.querySelector('.chapter-body').textContent);
  const matches = findCards(q);
  for (const ch of hits) results.append(resultButton(title(ch),'Правила',()=>navigate('#'+ch.id)));
  for (const card of matches) results.append(resultButton(card.name,card.category,()=>openCard(card.id,matches)));
  if (!results.childElementCount) results.textContent='Ничего не найдено';
}
let savedY = 0;
function menuOpen(open) {
  if (open === !menu.hidden) return;
  if (open) savedY = scrollY;
  menu.hidden = !open;
  main.hidden = open;
  menuToggle.setAttribute('aria-expanded',String(open));
  menuToggle.setAttribute('aria-label',open?'Закрыть меню':'Меню');
  document.body.classList.toggle('menu-open', open);
  if (open) { globalQuery.value=''; search(); }
  window.scrollTo(0,open ? 0 : savedY);
}
function navigate(hash) {
  menuOpen(false);
  if (hash === location.hash) route();
  else location.hash=hash;
}
let rangePlayers = 10;

function drawRange() {
  const n = rangePlayers;
  const bonus = n >= 8 ? 1 : 0;
  const storm = get('range-storm').checked;
  const psycho = get('range-psycho').checked;
  const zoom = get('range-zoom').checked;
  const raft = get('range-raft').checked;
  const reach = storm ? 1 : psycho ? n-1 : 1 + bonus;
  get('effective').textContent = storm ? 'Шторм — только соседи' : psycho ? 'Псих — дальность не ограничена' : 'Дальность БАХ — ' + reach;
  const shots = [];
  const seats = [];
  let count = 0;
  for (let i = 0; i < n; i++) {
    const angle = i * 2 * Math.PI / n;
    const x = 160 + 134 * Math.sin(angle);
    const y = 160 - 134 * Math.cos(angle);
    const baseDistance = Math.min(i,n-i);
    const distance = i === 0 ? 0 : storm ? baseDistance : Math.max(1, baseDistance + Number(raft) - Number(zoom));
    const reachable = i > 0 && (storm ? baseDistance === 1 : psycho || distance <= reach);
    if (reachable) {
      count++;
      shots.push('<line x1="160" y1="26" x2="'+x+'" y2="'+y+'"/>');
    }
    const state = i === 0 ? 'self' : reachable ? 'hit' : 'far';
    const label = i === 0 ? 'Ты' : 'Игрок '+i+', расстояние '+distance+(reachable?', в пределах БАХ':', вне дальности');
    seats.push('<span role="img" aria-label="'+label+'" class="'+state+'" style="left:'+x/3.2+'%;top:'+y/3.2+'%">'+(distance || 'Ты')+'</span>');
  }
  get('shots').innerHTML = shots.join('');
  get('seats').innerHTML = seats.join('');
  get('total').textContent = count+' из '+(n-1);
  const output = get('alive');
  output.value = n;
  output.previousElementSibling.disabled = n === 2;
  output.nextElementSibling.disabled = n === 10;
}
const aliveOutput = get('alive');
for (const delta of [-1,1]) {
  const button = delta < 0 ? aliveOutput.previousElementSibling : aliveOutput.nextElementSibling;
  button.onclick = () => {
    rangePlayers = Math.max(2, Math.min(10, rangePlayers + delta));
    drawRange();
  };
}

for (const id of ['range-storm','range-psycho','range-zoom','range-raft']) get(id).onchange = drawRange;

function route() {
  menuOpen(false);
  if (cardDialog.open) cardDialog.close();
  const id=location.hash.slice(1);
  const article=chapters.find(ch => ch.id===id);
  chapters.forEach(ch => ch.hidden=ch!==article);
  get('catalog').hidden=id!=='catalog';
  get('range').hidden=id!=='range';
  if (id==='range') drawRange();
  get('rules').hidden=!!article || id==='catalog' || id==='range';
  showGuide();
  if (!guide.hidden) get('rules').hidden=true;
  if (id==='catalog' && !grid.childElementCount) catalog();
  window.scrollTo(0,0);
}
menuToggle.onclick=()=>menuOpen(menu.hidden);
document.addEventListener('click',e=>{
  const a=e.target.closest('a');
  if (a && !menu.hidden) menuOpen(false);
  const button=e.target.closest('[data-card]');
  if (button) {
    const c=cardIndex.get(button.dataset.card);
    if(c) openCard(c.id,grid.contains(button)?filtered:[c]);
  }
});
document.addEventListener('keydown',e=>{
  if (e.key==='Escape' && !cardDialog.open) menuOpen(false);
});
get('dismiss').onclick=()=>cardDialog.close();
cardDialog.onclick=e=>{
  const rect=cardDialog.getBoundingClientRect();
  if(e.target===cardDialog && (e.clientY<rect.top || e.clientX<rect.left || e.clientX>rect.right)) cardDialog.close();
};
let startY;
get('dismiss').onpointerdown=e=>{startY=e.clientY;e.target.setPointerCapture(e.pointerId)};
get('dismiss').onpointerup=e=>{if(e.clientY-startY>35)cardDialog.close()};
globalQuery.oninput=search;
cardQuery.oninput=catalog;
get('print').onclick=()=>window.print();
window.addEventListener('hashchange',route);
route();
