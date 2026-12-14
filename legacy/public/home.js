import {icon, ask} from './module-actions.js';
import {learners, activeLearner, selectLearner, addLearner, studyKey} from './profiles.js';

const app = document.getElementById('app');
const el = (tag, cls, text) => Object.assign(document.createElement(tag), {className: cls || '', textContent: text || ''});
document.addEventListener('pointerdown', () => { document.documentElement.dataset.input = 'pointer'; }, true);
document.addEventListener('keydown', () => { delete document.documentElement.dataset.input; }, true);

async function load(path, options) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Could not load the library.');
  return data;
}

const currentLearner = activeLearner();
try { sessionStorage.setItem('whiz.activeLearner', currentLearner); } catch {}
function profilePicker() {
  const picker = el('select', 'profile-picker');
  picker.setAttribute('aria-label', 'Study profile on this device');
  picker.title = 'Study profile on this device';
  picker.add(new Option('My progress', ''));
  for (const {name,id} of learners()) picker.add(new Option(name,id));
  picker.add(new Option('New learner…','new'));
  picker.value = currentLearner;
  picker.onchange = async () => {
    const choice = picker.value;
    picker.value = currentLearner;
    try {
      if (choice === 'new') {
        const result = await ask({title:'New learner', description:'Keep a separate study history on this device.', label:'Learner name', submit:'Create profile'});
        if (!result?.value.trim()) return;
        addLearner(result.value.trim());
      } else selectLearner(choice);
      location.reload();
    } catch { alert('This browser could not save the study profile.'); }
  };
  document.querySelector('.bar nav').prepend(picker);
}
profilePicker();
addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});

async function library() {
  const title = el('div','library-title');
  const manage = el('button','secondary','Manage decks');
  title.append(el('h1','','Study decks'),manage);
  const search = el('input','deck-search');
  search.type = 'search';
  search.placeholder = 'Search decks by title or topic';
  search.setAttribute('aria-label', search.placeholder);
  const grid = el('div','deck-grid');
  const message = el('p','notice');
  message.setAttribute('role','status');
  app.replaceChildren(title,search,message,grid);
  let decks = [];
  async function refresh() {
    decks = (await load('/api/catalog')).packs.sort((a,b)=>a.title.localeCompare(b.title));
    filter();
  }
  async function editor() {
    const back = el('button','secondary','Back to library');
    back.prepend(icon('back'));
    back.onclick = () => location.assign('/');
    const body = el('section','pack-tools');
    app.replaceChildren(back,body);
    const {editLibrary} = await import('./admin.js');
    await editLibrary(body,refresh);
  }
  function tile(deck) {
    const card = el('article','deck-tile');
    const link = el('a','deck-open');
    link.href = '/p/'+deck.token+(deck.flashcards ? '#cards' : '');
    link.setAttribute('aria-label',deck.title);
    let saved;
    try { saved = JSON.parse(localStorage.getItem(studyKey('published',deck.id))); } catch {}
    const learned = new Set(saved?.cards?.learnedIds || []);
    const count = deck.cardIds.filter(id=>learned.has(id)).length;
    const glyph = el('span','deck-symbol'); glyph.append(icon(deck.flashcards ? 'cards' : 'quiz'));
    link.append(glyph,el('h2','',deck.title),el('span','deck-meta',[deck.flashcards && deck.flashcards+' cards',deck.questions && deck.questions+' questions'].filter(Boolean).join(' · ') || 'Empty deck'));
    if (deck.flashcards) {
      const bar = el('progress'); bar.max = deck.flashcards; bar.value = count;
      bar.setAttribute('aria-label',deck.title+' cards learned');
      link.append(bar,el('span','deck-meta',count+' of '+deck.flashcards+' learned'));
    }
    card.append(link);
    const paused = Object.entries(saved?.quizzes || {}).find(([,quiz]) => {
      const attempt = quiz[quiz.settings.bonusOnly ? 'bonus' : 'notes']?.attempt;
      return attempt && !attempt.completed;
    });
    if (paused) {
      const resume = el('a','secondary deck-resume','Continue quiz');
      resume.href='/p/'+deck.token+'?mode='+encodeURIComponent(paused[0])+'#continue';
      card.append(resume);
    }
    const menu = el('details','deck-menu');
    const toggle = el('summary','dots'); toggle.setAttribute('aria-label','Actions for '+deck.title); toggle.append(el('i'));
    const remove = el('button','secondary','Remove deck');
    remove.onclick = async () => {
      menu.open = false;
      if (!await ask({title:'Remove '+deck.title+'?', description:'Its study link will stop working. The deck will stay in Manage decks as a draft.',submit:'Remove deck',danger:true})) return;
      try {
        await load('/api/admin/'+encodeURIComponent(deck.id)+'/revoke',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:deck.revision})});
        await refresh(); message.textContent='Deck moved to drafts.'; search.focus();
      } catch(error) { message.textContent=error.message; }
    };
    menu.append(toggle,remove); card.append(menu);
    return card;
  }
  function filter() {
    const query = search.value.trim().toLowerCase();
    const matches = decks.filter(deck=>[deck.title,...deck.topics].some(text=>text.toLowerCase().includes(query)));
    grid.replaceChildren(...matches.map(tile));
    if (!matches.length) grid.append(el('p','muted',query ? 'No matching decks. Try another title or topic.' : 'Publish a deck in Manage decks to start studying.'));
  }
  manage.onclick=editor;
  search.oninput=filter;
  if(location.hash==='#editing') await editor();
  else await refresh();
}

try {
  const [route,key]=location.pathname.split('/').slice(1);
  if(route==='p'||route==='preview'){
    const draft=route==='preview';
    const result=await load((draft?'/api/admin/':'/api/p/')+encodeURIComponent(key));
    const pack=draft?result.pack:result;
    document.title=pack.title+' · Whiz';
    const {study}=await import('/learner.js');await study(pack,draft?'draft':'published');
  } else { await library(); }
} catch(error){
  const back=el('a','secondary','Back to library');back.href='/';
  app.replaceChildren(el('h1','','Unable to open this page'),el('p','',error.message),back);
}
