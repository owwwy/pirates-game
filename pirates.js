const get = id => document.getElementById(id);
const cards = JSON.parse(get('card-data').textContent);
const cardIndex = new Map(cards.map(card => [card.id, card]));
const chapters = [...document.querySelectorAll('.chapter')];
const searchDialog = get('search-dialog');
const cardDialog = get('card-dialog');
const globalQuery = get('global-query');
const cardQuery = get('card-query');
const deck = get('card-kind');
const category = get('card-category');
const grid = get('card-grid');
const batchSize = 12;
const sheets = new Map();
let filtered = cards;
let visible = batchSize;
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
  image.src = 'thumbs-' + String(card.sheet).padStart(2,'0') + '.webp';
  const x = -Math.round(card.position[0] * 3);
  thumb.style.setProperty('--x', x + '%');
  thumb.style.setProperty('--y', -card.position[1] + '%');
  thumb.append(image);
  const title = document.createElement('span');
  title.className = 'card-label';
  title.textContent = card.name;
  button.append(thumb, title);
  li.append(button);
  return li;
}

function renderCatalog() {
  grid.replaceChildren(...filtered.slice(0,visible).map(createCard));
  get('catalog-count').textContent = filtered.length
    ? `Показано ${Math.min(visible,filtered.length)} из ${filtered.length}`
    : 'Карты не найдены. Попробуй другое слово или сбрось фильтры.';
  get('more').hidden = filtered.length <= visible;
}

function updateCatalog() {
  const query = normalize(cardQuery.value);
  get('category-field').hidden = !['all','card'].includes(deck.value);
  if (get('category-field').hidden) category.value = 'all';
  const selection = cards.filter(card =>
    (deck.value === 'all' || card.kind === deck.value) &&
    (category.value === 'all' || card.category === category.value));
  filtered = query ? ranked(selection,query,card => card.name,card => card.text) : selection;
  visible = batchSize;
  renderCatalog();
}

function entries(parent, label, matches, makeButton) {
  if (!matches.length) return;
  const heading = document.createElement('h3');
  heading.textContent = label;
  parent.append(heading, ...matches.map(makeButton));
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

function goToChapter(chapter) {
  chapter.open = true;
  if (location.hash !== '#' + chapter.id) history.pushState(null,'','#' + chapter.id);
  chapter.scrollIntoView();
  chapter.querySelector('summary').focus({preventScroll: true});
  updateNav();
}

function renderSearch() {
  const query = normalize(globalQuery.value);
  const results = get('results');
  const chapterTitle = chapter => chapter.querySelector('summary strong').textContent;
  results.replaceChildren();
  if (!query) {
    entries(results, 'Разделы', [get('turn'),get('marks'),get('reactions'),get('elimination')], chapter =>
      resultButton(chapterTitle(chapter), '', () => { searchDialog.close(); goToChapter(chapter); }));
    return;
  }
  const matchedChapters = ranked(chapters,query,chapterTitle,chapter => chapter.querySelector('.chapter-body').textContent);
  const matchedCards = ranked(cards,query,card => card.name,card => card.text);
  entries(results,'Правила',matchedChapters,chapter => resultButton(chapterTitle(chapter),'',() => {
    searchDialog.close();
    goToChapter(chapter);
  }));
  entries(results,'Карты',matchedCards.slice(0,8),card => resultButton(card.name,card.category,() => openCard(card.id,matchedCards)));
  if (matchedCards.length > 8) {
    results.append(resultButton('Показать все совпадения в каталоге','',() => {
      searchDialog.close();
      cardQuery.value = globalQuery.value;
      deck.value = 'all';
      category.value = 'all';
      updateCatalog();
      location.hash = 'catalog';
      cardQuery.focus({preventScroll: true});
    }));
  }
  if (!matchedCards.length && !matchedChapters.length) results.textContent = 'Совпадений нет. Попробуй, например, «БАХ» или «Нычка».';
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

async function showCard() {
  const card = sequence[current];
  const token = ++requestId;
  const image = get('detail-image');
  get('detail-title').textContent = card.name;
  get('detail-text').textContent = card.text;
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
    if (token === requestId) setImageStatus('Изображение не загрузилось. Текст карты доступен ниже.');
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

function updateNav() {
  const section = location.hash === '#catalog' ? 'catalog' : 'rules';
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (link.dataset.nav === section) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  });
}

function openLinkedChapter() {
  const chapter = chapters.find(item => '#' + item.id === location.hash);
  if (chapter && !chapter.open) {
    chapter.open = true;
    chapter.scrollIntoView();
  }
  updateNav();
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-card]');
  if (button) {
    const card = cardIndex.get(button.dataset.card);
    openCard(card.id,button.closest('#card-grid') ? filtered : [card]);
  }
});
get('catalog-form').addEventListener('submit', event => event.preventDefault());
cardQuery.addEventListener('input',updateCatalog);
deck.addEventListener('change',updateCatalog);
category.addEventListener('change',updateCatalog);
get('more').addEventListener('click', () => {
  const start = visible;
  visible += batchSize;
  grid.append(...filtered.slice(start,visible).map(createCard));
  get('catalog-count').textContent = `Показано ${Math.min(visible,filtered.length)} из ${filtered.length}`;
  get('more').hidden = filtered.length <= visible;
  grid.children[start]?.querySelector('button')?.focus({preventScroll:true});
});
get('search-open').addEventListener('click', () => {
  searchDialog.showModal();
  renderSearch();
  globalQuery.focus();
});
globalQuery.addEventListener('input',renderSearch);
get('prev-card').addEventListener('click',() => stepCard(-1));
get('next-card').addEventListener('click',() => stepCard(1));
cardDialog.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft') stepCard(-1);
  if (event.key === 'ArrowRight') stepCard(1);
});
cardDialog.addEventListener('close', () => { requestId++; });
window.addEventListener('hashchange',openLinkedChapter);
get('print').addEventListener('click',() => window.print());

let closedBeforePrint = [];
window.addEventListener('beforeprint',() => {
  closedBeforePrint = chapters.filter(chapter => !chapter.open);
  closedBeforePrint.forEach(chapter => { chapter.open = true; });
});
window.addEventListener('afterprint',() => {
  closedBeforePrint.forEach(chapter => { chapter.open = false; });
});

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

openLinkedChapter();
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    updateCatalog();
  }, {rootMargin: '160px'});
  observer.observe(get('catalog'));
} else updateCatalog();
