(() => {
'use strict';
/* ---------- storage ---------- */
const LS = {
  g(k, d) { try { const v = localStorage.getItem('wc26_' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  s(k, v) { try { localStorage.setItem('wc26_' + k, JSON.stringify(v)); } catch {} }
};
/* ---------- state ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const main = $('#main');
let songs = [], by = {}, index = [], weeks = [];
let favs = LS.g('favs', []);
const LABEL = { te: 'తెలుగు', rom: 'English', en: 'Lyrics' };

/* ---------- song library (songs.json) ---------- */
function repairJson(t) {   // forgives the usual hand-editing slips: raw line breaks/tabs inside lyrics, trailing commas, BOM
  let o = '', inStr = false, esc = false;
  for (const c of t.replace(/^\uFEFF/, '')) {
    if (!inStr) { if (c === '"') inStr = true; o += c; continue; }
    if (esc) { o += c; esc = false; }
    else if (c === '\\') { o += c; esc = true; }
    else if (c === '"') { o += c; inStr = false; }
    else if (c === '\n') o += '\\n';
    else if (c === '\r') { /* drop */ }
    else if (c === '\t') o += '\\t';
    else if (c < ' ') o += ' ';
    else o += c;
  }
  return o;
}
function parseSongs(t) {
  try { return JSON.parse(t); } catch {}
  const fixed = repairJson(t);
  try { return JSON.parse(fixed); } catch {}
  return JSON.parse(fixed.replace(/,(\s*[\]}])/g, '$1'));
}
async function loadSongs() {
  const r = await fetch('songs.json');
  songs = parseSongs(await r.text());
  by = Object.fromEntries(songs.map(s => [s.id, s]));
  index = songs.map(s => ({
    s, h: [s.title, s.artist, s.album, s.category, s.language, (s.tags || []).join(' '), Object.values(s.lyrics).join(' ')].join(' ').toLowerCase()
  }));
}
function search(q) {
  const t = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!t.length) return [];
  return index.filter(x => t.every(w => x.h.includes(w)))
    .map(x => ({ s: x.s, k: t.some(w => x.s.title.toLowerCase().includes(w)) ? 0 : 1 }))
    .sort((a, b) => a.k - b.k).map(x => x.s);
}

/* ---------- Sunday sheet (sunday.txt): songs of the week + sermon summary ---------- */
const WKEYS = ['date', 'title', 'sermon', 'subheading', 'intro', 'series', 'speaker', 'scripture', 'summary', 'points', 'verses', 'songs', 'image', 'youtube', 'section', 'conclusion'];
const BUL = /^[-•*]\s*/;
function splitVerse(v) { const m = /^(.{2,70}?)\s+[—–|-]\s+(.+)$/.exec(v); return m ? { ref: m[1].trim(), text: m[2].trim() } : { ref: '', text: v }; }   // "John 3:16 — For God so loved..."
function parseWeeks(t) {
  return t.replace(/^\uFEFF/, '').replace(/\r/g, '').split(/^\s*---+\s*$/m).map(block => {
    const w = { date: '', title: '', sermon: '', subheading: '', series: '', speaker: '', scripture: '', summary: '', points: [], verses: [], sections: [], songs: [], image: '', youtube: '' };
    let k = null, sec = null, any = false;
    for (const raw of block.split('\n')) {
      const l = raw.trim();
      if (l.startsWith('#')) continue;                                    // comment line
      const m = /^([a-z]+)\s*:\s*(.*)$/i.exec(l), key = m && m[1].toLowerCase(), v = m ? m[2].trim() : '';
      if (sec && (key === 'verse' || key === 'note')) { sec.items.push(key === 'note' ? { t: 'n', text: v } : { t: 'v', ...splitVerse(v) }); continue; }   // verse: / note: only inside a section
      if (m && WKEYS.includes(key)) {
        any = true; k = key;
        if (key === 'section' || key === 'conclusion') { sec = { type: key, title: v, items: [] }; w.sections.push(sec); continue; }
        sec = null;
        if (key === 'points' || key === 'songs' || key === 'verses') { if (v) w[key].push(v.replace(BUL, '')); }
        else w[key === 'intro' ? 'subheading' : key] = v;
        continue;
      }
      if (!k) continue;
      if (sec) { if (l) sec.items.push(BUL.test(l) ? { t: 'b', text: l.replace(BUL, '') } : { t: 'p', text: l }); }
      else if (k === 'points' || k === 'songs' || k === 'verses') { if (l) w[k].push(l.replace(BUL, '')); }
      else if (k === 'summary') {
        if (l) w.summary += (w.summary === '' || w.summary.endsWith('\n\n') ? '' : ' ') + l;
        else if (w.summary && !w.summary.endsWith('\n\n')) w.summary += '\n\n';
      }
    }
    w.summary = w.summary.trim();
    return any && (w.date || w.songs.length || w.sermon || w.summary || w.sections.length) ? w : null;
  }).filter(Boolean);
}
async function loadWeeks() {
  weeks = [];
  try {
    const r = await fetch('sunday.txt', { cache: 'no-cache' });
    if (!r.ok) return;
    const find = n => { const k = String(n).trim().toLowerCase(); return by[n] || songs.find(s => s.id.toLowerCase() === k || s.title.toLowerCase() === k); };
    weeks = parseWeeks(await r.text()).map(w => ({ ...w, list: w.songs.map(find).filter(Boolean) })).sort((a, b) => b.date.localeCompare(a.date));
  } catch {}
}
let activeSet = null;   // songs of the setlist being played, so next / previous follows it
const contextList = id => { if (activeSet && activeSet.some(s => s.id === id)) return activeSet; for (const w of weeks) if (w.list.some(s => s.id === id)) return w.list; return songs; };   // prev / next follows the Sunday list
window.TLC = { get songs() { return songs; }, contextList };                                                              // used by extras.js (worship mode)
const fmtDate = d => { const x = new Date(d + 'T00:00:00'); return isNaN(x) ? d : x.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };

/* ---------- icon set (one consistent line style) ---------- */
const IP = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>', music: '<path d="M9 17.5V6.2l10-2v11.3"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
  play: '<path d="M8 5.6v12.8l10.5-6.4z" fill="currentColor" stroke-width="1.2"/>', globe: '<circle cx="12" cy="12" r="8.6"/><path d="M3.4 12h17.2M12 3.4c3 3 3 14.2 0 17.2M12 3.4c-3 3-3 14.2 0 17.2"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M4.5 17.5l5-4.6 3.8 3.4 2.7-2.3 3.5 3.3"/>', out: '<path d="M14 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4"/><path d="M10 16l4-4-4-4M14 12H4.5"/>',
  prayer: '<path d="M20.5 12a8.2 8.2 0 0 1-11.8 7.4L3.8 20.5l1.2-4.3A8.2 8.2 0 1 1 20.5 12z"/><path d="M12 15.6c-2.6-1.7-3.7-2.9-3.7-4.3a1.9 1.9 0 0 1 3.7-.7 1.9 1.9 0 0 1 3.7.7c0 1.4-1.1 2.6-3.7 4.3z"/>'
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IP[n]}</svg>`;
const TREE = '<svg class="i tree" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2 7.6 9.6h2.3L5.7 14.8h2.8L4.6 20h14.8l-3.9-5.2h2.8l-4.2-5.2h2.3z" fill="currentColor"/><rect x="10.7" y="19.6" width="2.6" height="2" rx=".6" fill="#b98a4a"/><path d="M12 1.2l.7 1.5 1.6.2-1.2 1.1.3 1.6-1.4-.8-1.4.8.3-1.6-1.2-1.1 1.6-.2z" fill="#f6d36b"/></svg>';

/* ---------- ui helpers ---------- */
const heart = '<svg viewBox="0 0 24 24"><path d="M12 21C5 16.5 2 13 2 9a5 5 0 0 1 10-1.5A5 5 0 0 1 22 9c0 4-3 7.5-10 12z"/></svg>';
const isFav = id => favs.includes(id);
const cover = s => `background:radial-gradient(circle at 25% 20%,hsl(45 85% 72%/.45),transparent 55%),linear-gradient(145deg,hsl(${34 + s.cover % 18} 60% 42%),hsl(${22 + s.cover % 14} 55% 15%))`;
const favBtn = id => `<button class="fav${isFav(id) ? ' on' : ''}" data-fav="${id}" aria-pressed="${isFav(id)}" aria-label="Favorite">${heart}</button>`;
const card = (s, i = 0) => `<article class="card" style="--i:${Math.min(i, 12)}"><a href="#/song/${s.id}" class="art" style="${cover(s)}" aria-hidden="true" tabindex="-1">${esc([...s.title][0])}</a><a href="#/song/${s.id}" class="meta"><b>${esc(s.title)}</b><small>${esc(s.artist)}</small><i>${esc(s.category)}</i></a>${favBtn(s.id)}</article>`;
const grid = a => `<div class="grid">${a.map((s, i) => card(s, i)).join('')}</div>`;
const empty = (em, t, d) => `<div class="empty"><span class="em" aria-hidden="true">${em}</span><b>${t}</b>${d}</div>`;
const searchBox = v => `<label class="sb">${ic('search')}<input id="q" type="search" autocomplete="off" placeholder="Search songs, artists..." aria-label="Search songs" value="${esc(v)}">${v ? '<button id="clr" aria-label="Clear search">✕</button>' : ''}</label>`;
function toast(m) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.append(t); setTimeout(() => t.remove(), 2200); }

/* ---------- favorites ---------- */
function toggleFav(id) {
  favs = isFav(id) ? favs.filter(x => x !== id) : [id, ...favs];
  LS.s('favs', favs);
  document.querySelectorAll(`[data-fav="${id}"]`).forEach(b => { b.classList.toggle('on', isFav(id)); b.setAttribute('aria-pressed', isFav(id)); });
  if (location.hash === '#/favs') render();
}

/* ---------- Sunday sheet views ---------- */
const hasSermon = w => !!(w.sermon || w.summary || w.subheading || w.points.length || w.verses.length || w.sections.length);
const ICON_CHURCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 1.5v4M10.2 3.2h3.6"/><path d="M12 5.8l4.2 2.6V21H7.8V8.4z"/><path d="M7.8 11.5H3.5V21h4.3M16.2 11.5h4.3V21h-4.3"/><path d="M10.3 21v-4a1.7 1.7 0 0 1 3.4 0v4M12 9.6v2.4M10.9 10.7h2.2"/></svg>';
const ICON_MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"/></svg>';
const fmtUS = d => { const x = new Date(d + 'T00:00:00'); return isNaN(x) ? d : x.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).toUpperCase(); };
const introOf = w => { if (w.subheading) return w.subheading; const t = (w.summary || '').split('\n\n')[0], m = /^.*?[.!?।](\s|$)/.exec(t); return (m ? m[0].trim() : t).slice(0, 140) || w.scripture; };
function sermonCard(w, latest, inPage) {   // the "Sunday Service" card
  const age = (Date.now() - new Date(w.date + 'T00:00:00')) / 864e5, isNew = latest && age <= 7;
  const yt = /^https?:\/\//i.test(w.youtube) ? esc(w.youtube) : '', intro = introOf(w), noImg = /^(none|no|off)$/i.test(w.image);
  const btn = inPage ? '<button class="sc-btn" type="button" data-goto="smBody">Read Sermon Summary</button>' : `<a class="sc-btn" href="#/sermon${latest ? '' : '/' + esc(w.date)}">Read Sermon Summary</a>`;
  return `<article class="sc"><div class="sc-top"><span class="sc-ico">${ICON_CHURCH}</span><span class="sc-kind">${esc(w.series || 'Sunday Service')}</span>${isNew ? '<span class="sc-new">NEW</span>' : ''}</div>
<div class="sc-date">${esc(fmtUS(w.date))}${w.speaker && noImg ? ' · ' + esc(w.speaker) : ''}</div><h3 class="sc-t">${esc(w.sermon || 'Sunday Message')}</h3>${intro ? `<p class="sc-i">${esc(intro)}</p>` : ''}
${noImg ? '' : `<div class="sc-img"><img src="${esc(w.image || 'sermon-default.svg')}" alt="" loading="lazy" onerror="this.onerror=null;this.src='sermon-default.svg'"><span class="sc-chip">${esc(w.speaker || "The Lord's Church")}</span></div>`}
${yt ? `<a class="sc-mic" href="${yt}" target="_blank" rel="noopener noreferrer"><span class="mic">${ICON_MIC}</span><span>Pastor's Sunday Message</span><span class="go" aria-hidden="true">↗</span></a>` : ''}${btn}</article>`;
}
const stripNo = s => s.replace(/^\s*\d+[.)]\s*/, '');
const verseHtml = v => { const o = typeof v === 'string' ? splitVerse(v) : v; return `<blockquote class="vq">${o.ref ? `<b>${rich(o.ref)}</b>` : ''}<span>${esc(o.text)}</span></blockquote>`; };
function itemsHtml(items) {
  let out = '', open = false;
  for (const it of items) {
    if (it.t === 'b') { if (!open) { out += '<ul class="sx-b">'; open = true; } out += `<li>${rich(it.text)}</li>`; continue; }
    if (open) { out += '</ul>'; open = false; }
    out += it.t === 'v' ? verseHtml(it) : it.t === 'n' ? `<div class="nt"><span aria-hidden="true">✦</span><span>${rich(it.text)}</span></div>` : `<p>${rich(it.text)}</p>`;
  }
  return out + (open ? '</ul>' : '');
}
const sectionHtml = (s, n) => `<article class="sx${s.type === 'conclusion' ? ' cl' : ''}"><div class="sx-h"><span class="sx-n" aria-hidden="true">${s.type === 'conclusion' ? '✓' : n}</span><h4>${esc(stripNo(s.title) || (s.type === 'conclusion' ? 'Conclusion' : 'Message'))}</h4></div><div class="sx-c">${itemsHtml(s.items)}</div></article>`;
function sermonHtml(w) {
  if (!hasSermon(w)) return '';
  let n = 0;
  const top = (w.speaker || w.scripture || w.summary) ? `<div class="sm"><small class="wk-k">SERMON SUMMARY</small>${(w.speaker || w.scripture) ? `<p class="sm-m">${[w.speaker, w.scripture].filter(Boolean).map(rich).join(' · ')}</p>` : ''}${w.summary ? `<div class="sm-s">${w.summary.split('\n\n').map(p => `<p>${rich(p)}</p>`).join('')}</div>` : ''}</div>` : '';
  const vs = w.verses.length ? `<div class="vs"><small class="wk-k">VERSES</small>${w.verses.map(verseHtml).join('')}</div>` : '';
  const secs = w.sections.map(s => sectionHtml(s, s.type === 'conclusion' ? 0 : ++n)).join('');
  const pts = w.points.length ? `<div class="sm"><div class="sm-p"><b>Key points</b><ol>${w.points.map(p => `<li>${rich(p)}</li>`).join('')}</ol></div></div>` : '';
  return `<div class="smw" id="smBody">${top}${vs}${secs}${pts}</div>`;
}
const weekHtml = (w, latest, noSermon) => (hasSermon(w) && !noSermon ? sermonCard(w, latest, false) : `<div class="wk"><small class="wk-k">${latest ? 'THIS SUNDAY' : 'SUNDAY SHEET'}</small><div class="wk-d">${esc(fmtDate(w.date))}</div>${w.title ? `<p class="wk-t">${esc(w.title)}</p>` : ''}</div>`)
+ `\n<h2>${latest ? 'Songs for this Sunday' : 'Songs'} <small>${w.list.length} ${w.list.length === 1 ? 'song' : 'songs'}</small></h2>${w.list.length ? grid(w.list) : empty('♪', 'Song list coming soon', 'The songs for this Sunday will appear here.')}`;

function wireVideo() {
  const t = $('#vtoggle'), w = $('#vwrap'), v = $('#wcv'); if (!t || !w || !v) return;
  const set = open => {
    w.classList.toggle('open', open); w.inert = !open;
    t.setAttribute('aria-expanded', open);
    t.innerHTML = open ? 'Hide video' : ic('play') + ' Watch video';
    if (open) { if (!v.getAttribute('src')) v.src = v.dataset.src; } else v.pause();   // the video only downloads when it is opened
  };
  t.onclick = () => set(!w.classList.contains('open'));
  $('#vhide').onclick = () => { set(false); t.focus({ preventScroll: true }); };
}

/* ---------- Bible ---------- */
const BOOKS = [ // id, English, Telugu, chapters
['GEN','Genesis','ఆదికాండము',50],['EXO','Exodus','నిర్గమకాండము',40],['LEV','Leviticus','లేవీయకాండము',27],['NUM','Numbers','సంఖ్యాకాండము',36],['DEU','Deuteronomy','ద్వితీయోపదేశకాండము',34],['JOS','Joshua','యెహోషువ',24],['JDG','Judges','న్యాయాధిపతులు',21],['RUT','Ruth','రూతు',4],['1SA','1 Samuel','1 సమూయేలు',31],['2SA','2 Samuel','2 సమూయేలు',24],['1KI','1 Kings','1 రాజులు',22],['2KI','2 Kings','2 రాజులు',25],['1CH','1 Chronicles','1 దినవృత్తాంతములు',29],['2CH','2 Chronicles','2 దినవృత్తాంతములు',36],['EZR','Ezra','ఎజ్రా',10],['NEH','Nehemiah','నెహెమ్యా',13],['EST','Esther','ఎస్తేరు',10],['JOB','Job','యోబు',42],['PSA','Psalms','కీర్తనలు',150],['PRO','Proverbs','సామెతలు',31],['ECC','Ecclesiastes','ప్రసంగి',12],['SNG','Song of Solomon','పరమగీతము',8],['ISA','Isaiah','యెషయా',66],['JER','Jeremiah','యిర్మీయా',52],['LAM','Lamentations','విలాపవాక్యములు',5],['EZK','Ezekiel','యెహెజ్కేలు',48],['DAN','Daniel','దానియేలు',12],['HOS','Hosea','హోషేయ',14],['JOL','Joel','యోవేలు',3],['AMO','Amos','ఆమోసు',9],['OBA','Obadiah','ఓబద్యా',1],['JON','Jonah','యోనా',4],['MIC','Micah','మీకా',7],['NAM','Nahum','నహూము',3],['HAB','Habakkuk','హబక్కూకు',3],['ZEP','Zephaniah','జెఫన్యా',3],['HAG','Haggai','హగ్గయి',2],['ZEC','Zechariah','జెకర్యా',14],['MAL','Malachi','మలాకీ',4],
['MAT','Matthew','మత్తయి',28],['MRK','Mark','మార్కు',16],['LUK','Luke','లూకా',24],['JHN','John','యోహాను',21],['ACT','Acts','అపొస్తలుల కార్యములు',28],['ROM','Romans','రోమీయులకు',16],['1CO','1 Corinthians','1 కొరింథీయులకు',16],['2CO','2 Corinthians','2 కొరింథీయులకు',13],['GAL','Galatians','గలతీయులకు',6],['EPH','Ephesians','ఎఫెసీయులకు',6],['PHP','Philippians','ఫిలిప్పీయులకు',4],['COL','Colossians','కొలొస్సయులకు',4],['1TH','1 Thessalonians','1 థెస్సలొనీకయులకు',5],['2TH','2 Thessalonians','2 థెస్సలొనీకయులకు',3],['1TI','1 Timothy','1 తిమోతికి',6],['2TI','2 Timothy','2 తిమోతికి',4],['TIT','Titus','తీతుకు',3],['PHM','Philemon','ఫిలేమోనుకు',1],['HEB','Hebrews','హెబ్రీయులకు',13],['JAS','James','యాకోబు',5],['1PE','1 Peter','1 పేతురు',5],['2PE','2 Peter','2 పేతురు',3],['1JN','1 John','1 యోహాను',5],['2JN','2 John','2 యోహాను',1],['3JN','3 John','3 యోహాను',1],['JUD','Jude','యూదా',1],['REV','Revelation','ప్రకటన గ్రంథము',22]
].map(([id, en, te, n]) => ({ id, en, te, n }));
const BK = Object.fromEntries(BOOKS.map(b => [b.id, b]));
const bcache = {};
let btok = 0;
function bookData(lang, id) {   // each book downloads once; the service worker keeps it for offline
  const k = lang + id;
  return bcache[k] || (bcache[k] = fetch(`bible/${lang}/${id}.json`).then(r => { if (!r.ok) throw 0; return r.json(); }).catch(e => { delete bcache[k]; throw e; }));
}
const bName = (b, l) => l === 'en' ? b.en : b.te;
function bibleNav(id, c) {
  const i = BOOKS.findIndex(b => b.id === id), b = BOOKS[i];
  const prev = c > 1 ? [id, c - 1] : i > 0 ? [BOOKS[i - 1].id, BOOKS[i - 1].n] : null;
  const next = c < b.n ? [id, c + 1] : i < BOOKS.length - 1 ? [BOOKS[i + 1].id, 1] : null;
  const lbl = (p, ar) => { const x = BK[p[0]]; const t = `${x.te} ${p[1]}`; return `<a href="#/bible/${p[0]}/${p[1]}">${ar ? '' : '← '}${esc(t)}${ar ? ' →' : ''}</a>`; };
  return `<nav class="pn" aria-label="Previous and next chapter">${prev ? lbl(prev) : '<span></span>'}${next ? lbl(next, 1) : ''}</nav>`;
}
/* Bible tools: verse cards, highlight, notes, share. Saved on this phone, work offline. */
let bhl = LS.g('bhl', {}), bnotes = LS.g('bnotes', {}), bctx = null, bref = null;   // bctx = { id, c, lang, vs, sel } for the chapter on screen
const HL = { y: 'Yellow', g: 'Green', b: 'Blue', p: 'Pink' }, VERSION = { te: 'IRV', en: 'WEB' };
const vkey = (id, c, v) => `${id}.${c}.${v}`;   // same highlight/note in Telugu and English
function bRef() {   // "John 3:16-18" or "John 3:16, 18"
  const { id, c, lang, sel } = bctx, ns = [...sel].sort((x, y) => x - y), parts = [];
  let a = ns[0], p = a;
  for (let i = 1; i <= ns.length; i++) { const n = ns[i]; if (n === p + 1) { p = n; continue; } parts.push(a === p ? '' + a : a + '-' + p); a = p = n; }
  return `${bName(BK[id], lang)} ${c}:${parts.join(', ')}`;
}
function bText() {
  const { lang, vs, sel } = bctx, ns = [...sel].sort((x, y) => x - y);
  const body = ns.length === 1 ? `“${vs[ns[0] - 1]}”` : ns.map(n => `${n} ${vs[n - 1]}`).join('\n');
  return `${body}\n\n— ${bRef()} (${VERSION[lang]})\nTLC Songs Book`;
}
function paintVerses() {
  const box = $('#bv'); if (!box || !bctx) return;
  const { id, c, vs, sel } = bctx;
  box.innerHTML = vs.map((t, i) => {
    if (!t) return '';
    const n = i + 1, k = vkey(id, c, n), h = bhl[k], note = bnotes[k];
    return `<article class="bvc${h ? ' h-' + h : ''}${sel.has(n) ? ' sel' : ''}" data-v="${n}" tabindex="0" role="button" aria-pressed="${sel.has(n)}"><span class="bvn">${n}</span><div class="bvt"><p>${esc(t)}</p>${note ? `<div class="bnote"><span aria-hidden="true">✎</span> ${esc(note)}</div>` : ''}</div></article>`;
  }).join('');
  updateBar();
}
function updateBar() {
  const bar = $('#bbar'); if (!bar) return;
  if (!bctx || !bctx.sel.size) { bar.hidden = true; bar.innerHTML = ''; return; }
  bar.hidden = false;
  bar.innerHTML = `<div class="bb-t"><b>${esc(bRef())}</b><button type="button" data-ba="x" aria-label="Deselect">✕</button></div><div class="bb-r"><div class="bb-c">${Object.keys(HL).map(k => `<button type="button" class="hlc c-${k}" data-ba="hl" data-c="${k}" aria-label="${HL[k]} highlight"></button>`).join('')}</div><button type="button" data-ba="note">✎ Note</button><button type="button" data-ba="share">↗ Share</button><button type="button" data-ba="copy">⧉ Copy</button><button type="button" data-ba="clear">⌫ Clear</button></div>`;
}
function openNote(n) {
  const { id, c, lang } = bctx, k = vkey(id, c, n), old = bnotes[k] || '';
  const el = document.createElement('div'); el.className = 'bsheet';
  el.innerHTML = `<div class="bs-in" role="dialog" aria-label="Verse note"><b>${esc(bName(BK[id], lang))} ${c}:${n}</b><textarea maxlength="1000" placeholder="Write your note…">${esc(old)}</textarea><div class="bs-a">${old ? '<button type="button" data-s="del">Delete</button>' : ''}<button type="button" data-s="cancel">Cancel</button><button type="button" class="pri" data-s="save">Save</button></div></div>`;
  document.body.append(el);
  const ta = $('textarea', el); ta.focus();
  el.onclick = e => {
    const a = e.target.closest('[data-s]');
    if (e.target === el || (a && a.dataset.s === 'cancel')) { el.remove(); return; }
    if (!a) return;
    if (a.dataset.s === 'del') delete bnotes[k];
    else { const v = ta.value.trim(); if (v) bnotes[k] = v; else delete bnotes[k]; }
    LS.s('bnotes', bnotes); el.remove();
    if (bctx) { bctx.sel.clear(); paintVerses(); }
    toast(a.dataset.s === 'del' ? 'Note deleted' : 'Note saved');
  };
}
async function bCopy(share) {
  const t = bText();
  try { if (share && navigator.share) { await navigator.share({ text: t }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(t); toast(share ? 'Verse copied — paste it anywhere' : 'Copied'); } catch { prompt('Copy this verse', t); }
}
document.addEventListener('click', e => {
  if (!bctx) return;
  const a = e.target.closest('[data-ba]');
  if (a) {
    const { id, c, sel } = bctx, ns = [...sel], act = a.dataset.ba;
    if (act === 'x') { sel.clear(); paintVerses(); }
    else if (act === 'hl') {
      const col = a.dataset.c, all = ns.every(n => bhl[vkey(id, c, n)] === col);
      ns.forEach(n => { const k = vkey(id, c, n); if (all) delete bhl[k]; else bhl[k] = col; });
      LS.s('bhl', bhl); sel.clear(); paintVerses(); toast(all ? 'Highlight removed' : 'Highlighted');
    }
    else if (act === 'note') { if (ns.length !== 1) toast('Select one verse to add a note'); else openNote(ns[0]); }
    else if (act === 'share') bCopy(true);
    else if (act === 'copy') bCopy(false);
    else if (act === 'clear') {
      const has = ns.filter(n => bhl[vkey(id, c, n)] || bnotes[vkey(id, c, n)]);
      if (!has.length) { toast('Nothing to clear'); return; }
      if (has.some(n => bnotes[vkey(id, c, n)]) && !confirm('Clear the highlight and note from the selected verse' + (has.length > 1 ? 's' : '') + '?')) return;
      has.forEach(n => { const k = vkey(id, c, n); delete bhl[k]; delete bnotes[k]; });
      LS.s('bhl', bhl); LS.s('bnotes', bnotes); sel.clear(); paintVerses(); toast('Cleared');
    }
    return;
  }
  const card = e.target.closest('.bvc');
  if (card && card.closest('#bv')) { const n = +card.dataset.v; bctx.sel.has(n) ? bctx.sel.delete(n) : bctx.sel.add(n); paintVerses(); const again = $(`.bvc[data-v="${n}"]`); if (again) again.focus({ preventScroll: true }); }
});
document.addEventListener('keydown', e => {
  const card = e.target.closest && e.target.closest('.bvc');
  if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); card.click(); }
});
function markRef() {   // glow + scroll to the verse(s) a link pointed at
  if (!bref || !bctx || bref.id !== bctx.id || bref.c !== bctx.c) return;
  let first = null;
  for (let n = bref.a; n <= bref.z; n++) { const e = $(`.bvc[data-v="${n}"]`); if (e) { e.classList.add('ref'); first = first || e; } }
  bref = null;
  if (first) setTimeout(() => first.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150);
}
function loadChapter(id, c, lang) {
  const tok = ++btok, box = $('#bv'); if (!box) return;
  bookData(lang, id).then(ch => {
    if (tok !== btok || !$('#bv')) return;
    const vs = ch[c - 1];
    if (vs && vs.length) { bctx = { id, c, lang, vs, sel: new Set() }; paintVerses(); markRef(); }
    else { bctx = null; box.innerHTML = '<div class="bmsg">This chapter is not available.</div>'; updateBar(); }
  }).catch(() => { if (tok === btok && $('#bv')) { bctx = null; updateBar(); $('#bv').innerHTML = `<div class="bmsg">${navigator.onLine ? 'Could not load this book.' : 'Offline. Open this book once while online to save it.'}</div>`; } });
}

/* ---------- Prayer requests (saved on the phone first, then sent to the Google Sheet; waits for internet if offline) ---------- */
const PCATS = ['Healing', 'Family', 'Guidance', 'Thanksgiving', 'Other'];
let prayers = LS.g('prayers', []), pcat = 'Healing', psending = false;
const savePrayers = () => LS.s('prayers', prayers);
async function sendPrayer(p) {
  if (!API) return true;                      // local test mode, same as sign-in
  if (!navigator.onLine) return false;
  const r = await signInSheet({ action: 'prayer', id: p.id, username: p.name, phone: p.phone, category: p.cat, request: p.text, anonymous: p.anon, ts: p.ts }, 1);
  return !!(r && r.ok);
}
async function flushPrayers() {
  if (psending) return; psending = true;
  try { for (const p of prayers.filter(x => x.st === 'pending')) { if (await sendPrayer(p)) { p.st = 'sent'; savePrayers(); } else break; } }
  finally { psending = false; }
  refreshPrayerList();
}
const prayerList = () => prayers.length ? prayers.map(p => `<article class="pr-i${p.done ? ' done' : ''}"><div class="pr-h"><span class="pr-c">${esc(p.cat)}</span><span class="pr-d">${esc(new Date(p.ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }))}</span>${p.done ? '<span class="pr-s sent">🙌 Answered</span>' : `<span class="pr-s ${p.st}">${p.st === 'sent' ? '✓ Sent' : '◷ Waiting to send'}</span>`}</div><p>${esc(p.text)}</p><div class="pr-a">${p.st === 'pending' ? `<button type="button" data-pr="${p.id}">Send now</button>` : ''}<button type="button" data-pd="${p.id}">${p.done ? '↺ Reopen' : '🙌 Mark answered'}</button><button type="button" data-px="${p.id}">Delete</button></div></article>`).join('') : empty('🙏', 'No requests yet', 'Prayer requests you send will be listed here.');
function refreshPrayerList() {
  const l = $('#plist'); if (l) l.innerHTML = prayerList();
  const c = $('#pcount'); if (c) c.textContent = prayers.length || '';
}
function wirePrayer() {
  const f = $('#pf'); if (!f) return;
  refreshPrayerList();
  $('#pcats').onclick = e => { const b = e.target.closest('[data-pc]'); if (!b) return; pcat = b.dataset.pc; document.querySelectorAll('#pcats .chip').forEach(x => x.classList.toggle('on', x === b)); };
  f.onsubmit = async e => {
    e.preventDefault();
    const el = f.elements, err = $('#perr'), btn = $('.pr-go', f);
    const name = el.n.value.trim(), text = el.t.value.trim(), phone = el.p.value.replace(/\D/g, '').slice(-10);
    if (name.length < 2) return err.textContent = 'Please enter your name.';
    if (el.p.value.trim() && phone.length < 10) return err.textContent = 'Enter a valid 10-digit phone number, or leave it empty.';
    if (text.length < 5) return err.textContent = 'Please write your prayer request.';
    err.textContent = '';
    prayers.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ts: Date.now(), name, phone, cat: pcat, text, anon: el.a.checked, st: 'pending', done: false });
    savePrayers(); el.t.value = ''; btn.disabled = true; refreshPrayerList();
    await flushPrayers();
    btn.disabled = false;
    toast(prayers[0] && prayers[0].st === 'sent' ? 'Prayer request sent 🙏' : 'Saved — it will be sent when you are online');
  };
  $('#plist').onclick = e => {
    const d = e.target.closest('[data-pd]'), x = e.target.closest('[data-px]'), r = e.target.closest('[data-pr]');
    if (d) { const p = prayers.find(q => q.id === d.dataset.pd); if (p) { p.done = !p.done; savePrayers(); refreshPrayerList(); } }
    else if (x) { if (confirm('Delete this request from this phone? If it was already sent, the prayer team still has it.')) { prayers = prayers.filter(q => q.id !== x.dataset.px); savePrayers(); refreshPrayerList(); } }
    else if (r) { toast('Sending…'); flushPrayers(); }
  };
}
addEventListener('online', flushPrayers);

/* ---------- Scripture links: "John 3:16" in a sermon opens the verse ---------- */
const EN_ALIAS = { GEN: ['Gen', 'Genesis'], EXO: ['Exod', 'Ex', 'Exodus'], LEV: ['Lev', 'Leviticus'], NUM: ['Num', 'Numbers'], DEU: ['Deut', 'Deuteronomy'], JOS: ['Josh', 'Joshua'], JDG: ['Judg', 'Judges'], RUT: ['Ruth'], '1SA': ['1 Sam', '1 Samuel'], '2SA': ['2 Sam', '2 Samuel'], '1KI': ['1 Kgs', '1 Kings'], '2KI': ['2 Kgs', '2 Kings'], '1CH': ['1 Chr', '1 Chronicles'], '2CH': ['2 Chr', '2 Chronicles'], EZR: ['Ezra'], NEH: ['Neh', 'Nehemiah'], EST: ['Esth', 'Esther'], JOB: ['Job'], PSA: ['Ps', 'Psalm', 'Psalms'], PRO: ['Prov', 'Proverbs'], ECC: ['Eccl', 'Ecclesiastes'], SNG: ['Song of Solomon', 'Song of Songs'], ISA: ['Isa', 'Isaiah'], JER: ['Jer', 'Jeremiah'], LAM: ['Lam', 'Lamentations'], EZK: ['Ezek', 'Ezekiel'], DAN: ['Dan', 'Daniel'], HOS: ['Hos', 'Hosea'], JOL: ['Joel'], AMO: ['Amos'], OBA: ['Obad', 'Obadiah'], JON: ['Jonah'], MIC: ['Mic', 'Micah'], NAM: ['Nah', 'Nahum'], HAB: ['Hab', 'Habakkuk'], ZEP: ['Zeph', 'Zephaniah'], HAG: ['Hag', 'Haggai'], ZEC: ['Zech', 'Zechariah'], MAL: ['Mal', 'Malachi'], MAT: ['Matt', 'Matthew'], MRK: ['Mk', 'Mark'], LUK: ['Lk', 'Luke'], JHN: ['Jn', 'John'], ACT: ['Acts'], ROM: ['Rom', 'Romans'], '1CO': ['1 Cor', '1 Corinthians'], '2CO': ['2 Cor', '2 Corinthians'], GAL: ['Gal', 'Galatians'], EPH: ['Eph', 'Ephesians'], PHP: ['Phil', 'Philippians'], COL: ['Col', 'Colossians'], '1TH': ['1 Thess', '1 Thessalonians'], '2TH': ['2 Thess', '2 Thessalonians'], '1TI': ['1 Tim', '1 Timothy'], '2TI': ['2 Tim', '2 Timothy'], TIT: ['Titus'], PHM: ['Philem', 'Philemon'], HEB: ['Heb', 'Hebrews'], JAS: ['Jas', 'James'], '1PE': ['1 Pet', '1 Peter'], '2PE': ['2 Pet', '2 Peter'], '1JN': ['1 Jn', '1 John'], '2JN': ['2 Jn', '2 John'], '3JN': ['3 Jn', '3 John'], JUD: ['Jude'], REV: ['Rev', 'Revelation'] };
const TE_EXTRA = { PSA: ['కీర్తన', 'కీర్తనల గ్రంథము'], JHN: ['యోహాను సువార్త'], MAT: ['మత్తయి సువార్త'], MRK: ['మార్కు సువార్త'], LUK: ['లూకా సువార్త'] };
const ALIAS = {};
for (const b of BOOKS) {
  for (const a of [...EN_ALIAS[b.id], b.en]) ALIAS[a.toLowerCase().replace(/\s+/g, ' ')] = b.id;
  for (const a of [b.te, b.te.replace(/ము$/, 'ం'), ...(TE_EXTRA[b.id] || [])]) ALIAS[a] = b.id;
}
const REF_RE = new RegExp('(?<![\\p{L}\\p{N}])(' + Object.keys(ALIAS).sort((x, y) => y.length - x.length).map(a => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')).join('|') + ')\\.?\\s*(\\d{1,3})\\s*[:.]\\s*(\\d{1,3})(?:\\s*[-–—]\\s*(\\d{1,3}))?(?!\\d)', 'giu');
const linkRefs = html => html.replace(REF_RE, (m, name, c, v1, v2) => {
  const id = ALIAS[name.toLowerCase().replace(/\s+/g, ' ')], b = BK[id];
  if (!b || +c < 1 || +c > b.n || +v1 < 1) return m;
  const v = v2 && +v2 > +v1 ? `${v1}-${v2}` : v1;
  return `<a class="vref" href="#/bible/${id}/${+c}/${v}" data-b="${id}" data-c="${+c}" data-v="${v}">${m}</a>`;
});
const rich = t => linkRefs(esc(t));
async function openRef(id, c, v) {   // little pop-up with the verse, no need to leave the sermon
  const $o = $('.bsheet.rs'); if ($o) $o.remove();
  const [a, z] = String(v).split('-').map(Number), last = z || a;
  let lang = LS.g('blang', 'te');
  const el = document.createElement('div'); el.className = 'bsheet rs';
  const paint = async () => {
    el.innerHTML = `<div class="bs-in" role="dialog" aria-label="Scripture"><b>${esc(bName(BK[id], lang))} ${c}:${esc(v)}</b><div class="rs-v" id="rsv"><div class="bmsg">Loading…</div></div><div class="bs-a"><button type="button" data-rs="lang">${lang === 'te' ? 'English' : 'తెలుగు'}</button><button type="button" data-rs="open">Open in Bible</button><button type="button" class="pri" data-rs="x">Close</button></div></div>`;
    const box = $('#rsv', el);
    try { const ch = (await bookData(lang, id))[c - 1] || [], out = []; for (let n = a; n <= last; n++) if (ch[n - 1]) out.push(`<p><sup>${n}</sup>${esc(ch[n - 1])}</p>`); box.innerHTML = out.join('') || '<div class="bmsg">Verse not found.</div>'; }
    catch { box.innerHTML = `<div class="bmsg">${navigator.onLine ? 'Could not load this book.' : 'Offline. Open this book once while online to save it.'}</div>`; }
  };
  document.body.append(el); paint();
  el.onclick = e => {
    const b = e.target.closest('[data-rs]');
    if (e.target === el || (b && b.dataset.rs === 'x')) el.remove();
    else if (b && b.dataset.rs === 'lang') { lang = lang === 'te' ? 'en' : 'te'; LS.s('blang', lang); paint(); }
    else if (b && b.dataset.rs === 'open') { el.remove(); location.hash = `#/bible/${id}/${c}/${v}`; }
  };
}

/* ---------- Verse of the Day, shareable verse card, daily streak ---------- */
const VOTD = [['JHN',3,16],['PSA',23,1],['PHP',4,13],['ISA',41,10],['JER',29,11],['ROM',8,28],['PRO',3,5],['PSA',46,1],['MAT',11,28],['JOS',1,9],['ROM',12,2],['PSA',119,105],['2TI',1,7],['PHP',4,6],['ISA',40,31],['PSA',27,1],['MAT',6,33],['HEB',11,1],['GAL',5,22],['1CO',13,4],['EPH',2,8],['JHN',14,6],['PSA',121,1],['ROM',5,8],['LAM',3,22],['PRO',16,3],['MAT',28,20],['2CO',5,17],['COL',3,23],['PSA',91,1],['1JN',4,8],['JAS',1,5],['1PE',5,7],['ISA',26,3],['PSA',34,8],['MAT',5,16],['JHN',15,5],['ROM',15,13],['PSA',37,4],['DEU',31,6],['NAM',1,7],['HAB',3,19],['ZEP',3,17],['2CO',12,9],['PSA',103,1],['JHN',10,10],['LUK',1,37],['MRK',9,23],['ACT',1,8],['1TH',5,16],['REV',3,20],['PSA',118,24],['PSA',16,11],['PRO',18,10],['ISA',43,2],['MAT',7,7],['JOL',2,25],['PSA',100,4],['1JN',1,9]];
const VOTD_XM = [['LUK',2,11],['LUK',2,14],['ISA',9,6],['JHN',1,14],['LUK',2,10],['MIC',5,2],['ISA',7,14],['JHN',3,16],['GAL',4,4],['LUK',1,37],['LUK',1,30],['MAT',2,10],['LUK',2,19],['2CO',9,15],['ROM',5,8],['1JN',4,9],['PHP',2,6],['LUK',1,46],['ISA',60,1],['LUK',2,20],['MAT',2,11],['PSA',98,4],['JHN',1,5],['ISA',11,1],['LUK',2,13]];
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function todaysVerse() {
  const n = new Date(), xm = document.documentElement.classList.contains('xm') && n.getMonth() === 11 && n.getDate() <= 25;
  const doy = Math.floor((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(n.getFullYear(), 0, 0)) / 864e5);
  return xm ? VOTD_XM[(n.getDate() - 1) % VOTD_XM.length] : VOTD[doy % VOTD.length];
}
function bumpStreak() {   // +1 for each day in a row the app is opened
  const s = LS.g('streak', { last: '', n: 0 }), n = new Date(), t = ymd(n), y = ymd(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1));
  if (s.last !== t) { s.n = s.last === y ? s.n + 1 : 1; s.last = t; LS.s('streak', s); }
  return s.n;
}
let vodCur = null;
const vodHtml = () => `<section class="vod" id="vod"><div class="vod-h"><small class="wk-k">VERSE OF THE DAY</small><span class="vod-s" id="vods"></span></div><p class="vod-t" id="vodt">…</p><div class="vod-r"><a class="vod-ref" id="vodr" href="#/bible"></a><div class="vod-a"><button type="button" data-vd="lang" id="vodl"></button><button type="button" data-vd="img">${ic('image')}<span>Share card</span></button></div></div></section>`;
async function wireVod() {
  const box = $('#vod'); if (!box) return;
  const [id, c, v] = todaysVerse(), lang = LS.g('blang', 'te'), b = BK[id];
  const n = bumpStreak(); $('#vods').textContent = `🔥 ${n} day${n > 1 ? 's' : ''}`;
  $('#vodl').innerHTML = ic('globe') + '<span>' + (lang === 'te' ? 'English' : 'తెలుగు') + '</span>'; $('#vodt').dataset.l = lang;
  const ref = `${bName(b, lang)} ${c}:${v}`, r = $('#vodr'); r.textContent = ref; r.href = `#/bible/${id}/${c}/${v}`;
  try {
    const t = ((await bookData(lang, id))[c - 1] || [])[v - 1];
    if (!$('#vodt')) return;
    if (!t) throw 0;
    $('#vodt').textContent = t.replace(/^[“"]\s*|\s*[”"]$/g, ''); vodCur = { id, c, v, lang, text: t, ref };
  } catch { if ($('#vodt')) $('#vodt').textContent = navigator.onLine ? 'Could not load today’s verse.' : 'Open the Bible once while online to see the verse of the day offline.'; vodCur = null; }
}
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const wrapText = (g, text, maxW) => { const out = []; let line = ''; for (const w of text.split(/\s+/)) { const t = line ? line + ' ' + w : w; if (line && g.measureText(t).width > maxW) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; };
async function makeVerseImage(text, ref, lang) {
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), xm = document.documentElement.classList.contains('xm');
  try { await document.fonts.load('italic 500 40px "Cormorant Garamond"'); } catch {}
  const bg = g.createLinearGradient(0, 0, W, H);
  if (xm) { bg.addColorStop(0, '#8c1c22'); bg.addColorStop(.5, '#4a0f15'); bg.addColorStop(1, '#14513a'); } else { bg.addColorStop(0, '#2c1f0b'); bg.addColorStop(1, '#0c0905'); }
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 80; i++) { g.fillStyle = `rgba(255,255,255,${.1 + (i % 5) * .05})`; g.beginPath(); g.arc((i * 197) % W, (i * 389) % H, 1.5 + (i % 4), 0, 6.283); g.fill(); }
  g.strokeStyle = 'rgba(232,196,104,.75)'; g.lineWidth = 4; rr(g, 40, 40, W - 80, H - 80, 36); g.stroke();
  g.strokeStyle = 'rgba(232,196,104,.28)'; g.lineWidth = 2; rr(g, 64, 64, W - 128, H - 128, 26); g.stroke();
  g.textAlign = 'center'; g.fillStyle = '#e8c468'; g.font = '600 30px system-ui,sans-serif';
  g.fillText(xm ? '✦  MERRY CHRISTMAS  ✦' : '✦  VERSE OF THE DAY  ✦', W / 2, 150);
  const fam = lang === 'te' ? '"Noto Sans Telugu","Nirmala UI","Gautami",sans-serif' : '"Cormorant Garamond",Georgia,serif', sty = lang === 'te' ? '600' : 'italic 500';
  let size = 64, lines; const maxW = W - 230, maxH = 720;
  for (; ; size -= 3) { g.font = `${sty} ${size}px ${fam}`; lines = wrapText(g, /^[“"]/.test(text) ? text : '“' + text + '”', maxW); if (lines.length * size * 1.5 <= maxH || size <= 28) break; }
  const lh = size * 1.5, y0 = 230 + (maxH - lines.length * lh) / 2 + size * .9;
  g.fillStyle = '#fff7e6'; lines.forEach((l, i) => g.fillText(l, W / 2, y0 + i * lh));
  g.fillStyle = '#e8c468'; g.font = '700 46px "Noto Sans Telugu",Georgia,serif'; g.fillText('— ' + ref, W / 2, 1040);
  g.fillStyle = 'rgba(232,196,104,.5)'; g.fillRect(W / 2 - 60, 1075, 120, 3);
  try {
    const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'lords-church.png'; });
    g.save(); rr(g, W / 2 - 55, 1110, 110, 110, 24); g.clip(); g.drawImage(im, W / 2 - 55, 1110, 110, 110); g.restore();
  } catch {}
  g.fillStyle = '#f3dc9b'; g.font = '600 30px system-ui,sans-serif'; g.fillText("TLC Songs Book · The Lord's Church", W / 2, 1275);
  return new Promise(res => cv.toBlob(res, 'image/png'));
}
async function shareVerseCard() {
  if (!vodCur) { toast('Verse is not ready yet'); return; }
  toast('Making your card…');
  let blob; try { blob = await makeVerseImage(vodCur.text, vodCur.ref, vodCur.lang); } catch { toast('Could not make the card'); return; }
  const url = URL.createObjectURL(blob), file = new File([blob], 'verse-of-the-day.png', { type: 'image/png' }), ref = vodCur.ref;
  const el = document.createElement('div'); el.className = 'ntc';
  el.innerHTML = `<div class="ntc-card" role="dialog" aria-modal="true" aria-label="Verse card"><div class="ntc-h"><span class="ntc-b" aria-hidden="true">🖼</span><div><b>Verse card</b><small>${esc(ref)}</small></div><button type="button" data-n="x" aria-label="Close">✕</button></div><div class="ntc-i"><img src="${url}" alt="${esc(ref)}"></div><div class="ntc-a"><button type="button" data-n="save">⬇ Save</button><button type="button" class="pri" data-n="share">↗ Share</button></div></div>`;
  document.body.append(el); document.documentElement.classList.add('ntc-open');
  const shut = () => { el.remove(); URL.revokeObjectURL(url); document.documentElement.classList.remove('ntc-open'); };
  el.onclick = async e => {
    const b = e.target.closest('[data-n]');
    if (e.target === el || (b && b.dataset.n === 'x')) { shut(); return; }
    if (!b) return;
    if (b.dataset.n === 'save') { const a = document.createElement('a'); a.href = url; a.download = 'verse-of-the-day.png'; a.click(); toast('Saved'); return; }
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: ref + ' · TLC Songs Book' }); return; } if (navigator.share) { await navigator.share({ text: `“${vodCur.text}”\n— ${ref}\nTLC Songs Book` }); return; } } catch (err) { if (err.name === 'AbortError') return; }
    toast('Use Save, then share the picture');
  };
}

/* ---------- Reading plans with progress ---------- */
const ALLCH = BOOKS.flatMap(b => Array.from({ length: b.n }, (_, i) => [b.id, i + 1]));
const splitDays = (list, n) => Array.from({ length: n }, (_, d) => list.slice(Math.floor(d * list.length / n), Math.floor((d + 1) * list.length / n)));
const PLANS = [
  { id: 'xmas', name: 'The Christmas Story', desc: '25 days · promise to the manger', days: [['GEN',3],['ISA',7],['ISA',9],['ISA',11],['MIC',5],['ISA',40],['MAL',3],['PSA',96],['PSA',98],['ISA',53],['ISA',60],['ISA',61],['JHN',1],['GAL',4],['PHP',2],['HEB',1],['COL',1],['REV',21],['REV',22],['MAT',1],['LUK',1],['MAT',2],['PSA',100],['PSA',148],['LUK',2]].map(x => [x]) },
  { id: 'john', name: 'Gospel of John', desc: '21 days · one chapter a day', days: Array.from({ length: 21 }, (_, i) => [['JHN', i + 1]]) },
  { id: 'prov', name: 'Proverbs', desc: '31 days · wisdom for each day of the month', days: Array.from({ length: 31 }, (_, i) => [['PRO', i + 1]]) },
  { id: 'nt90', name: 'New Testament in 90 days', desc: '90 days · about 3 chapters a day', days: splitDays(ALLCH.slice(ALLCH.findIndex(x => x[0] === 'MAT')), 90) },
  { id: 'year', name: 'Bible in a Year', desc: '365 days · Genesis to Revelation', days: splitDays(ALLCH, 365) }
];
const planSt = () => LS.g('plans', {});
const ring = pct => `<svg class="ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.9155" class="rg-bg"/><circle cx="18" cy="18" r="15.9155" class="rg-fg" stroke-dasharray="${pct} ${100 - pct}" transform="rotate(-90 18 18)"/><text x="18" y="21.5" text-anchor="middle">${pct}%</text></svg>`;
function dayChips(day, lang) {
  return day.map(([id, c]) => `<a class="pl-r" href="#/bible/${id}/${c}">${esc(bName(BK[id], lang))} ${c}</a>`).join('');
}

/* ---------- Setlists for the worship team (share one link) ---------- */
let sets = LS.g('sets', []), curSet = null, sharedSet = null;
const saveSets = () => LS.s('sets', sets);
const setSongs = ids => ids.map(i => by[i]).filter(Boolean);
function sedList() {
  const l = $('#slist'); if (!l || !curSet) return;
  const a = setSongs(curSet.ids); activeSet = a;
  l.innerHTML = a.length ? a.map((x, i) => `<div class="sl-i"><span class="sl-n">${i + 1}</span><a class="sl-t" href="#/song/${esc(x.id)}"><b>${esc(x.title)}</b><small>${esc(x.artist)}</small></a><div class="sl-c"><button type="button" data-se="up" data-i="${i}" aria-label="Move up"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" data-se="dn" data-i="${i}" aria-label="Move down"${i === a.length - 1 ? ' disabled' : ''}>↓</button><button type="button" data-se="rm" data-i="${i}" aria-label="Remove">✕</button></div></div>`).join('') : '<div class="bmsg">No songs yet. Search below and tap a song to add it.</div>';
  const c = $('#scount'); if (c) c.textContent = a.length ? a.length + (a.length === 1 ? ' song' : ' songs') : '';
}
function sedSearch() {
  const box = $('#sres'); if (!box || !curSet) return;
  const q = ($('#sq') || {}).value ? $('#sq').value.trim() : '';
  const r = q ? search(q).slice(0, 20) : (weeks[0] && weeks[0].list.length ? weeks[0].list : songs.slice(0, 10));
  box.innerHTML = (q ? '' : '<small class="wk-k" style="margin:4px 0 6px">THIS SUNDAY’S SONGS</small>') + (r.map(x => `<button type="button" class="sr-i" data-se="add" data-id="${esc(x.id)}"><span>${curSet.ids.includes(x.id) ? '✓' : '＋'}</span><b>${esc(x.title)}</b><small>${esc(x.artist)}</small></button>`).join('') || '<div class="bmsg">No songs found.</div>');
}
function playSet(list) {
  if (!list.length) { toast('Add songs first'); return; }
  activeSet = list; location.hash = '#/song/' + list[0].id;
  let tries = 0; const t = setInterval(() => { const b = $('#wmBtn'); if (b) { clearInterval(t); b.click(); } else if (++tries > 25) clearInterval(t); }, 120);
}
async function shareText(title, text, url) {
  try { if (navigator.share) { await navigator.share({ title, text, url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url ? text + '\n' + url : text); toast('Copied — paste it anywhere'); } catch { prompt('Copy this', url || text); }
}

/* ---------- Sermon notes (kept per sermon, on this phone) ---------- */
let snotes = LS.g('snotes', {});
const notesHtml = w => `<section class="sn"><div class="sn-h"><b>✎ My notes</b><small id="snst">${snotes[w.date] ? 'Saved ✓' : ''}</small></div><textarea id="sntx" data-d="${esc(w.date)}" maxlength="4000" placeholder="Write what God is saying to you…">${esc(snotes[w.date] || '')}</textarea><div class="sn-a"><button type="button" data-sn="copy">Copy</button><button type="button" data-sn="share">↗ Share</button><button type="button" data-sn="clear">Clear</button></div></section>`;
function wireNotes() {
  const t = $('#sntx'); if (!t) return; let tm;
  t.oninput = () => { clearTimeout(tm); const st = $('#snst'); if (st) st.textContent = '…'; tm = setTimeout(() => { const v = t.value; if (v.trim()) snotes[t.dataset.d] = v; else delete snotes[t.dataset.d]; LS.s('snotes', snotes); const s2 = $('#snst'); if (s2) s2.textContent = v.trim() ? 'Saved ✓' : ''; }, 500); };
}

/* ---------- Calendar reminder for the church notice ---------- */
function addToCalendar() {
  const e = NOTICE.event; if (!e) return;
  const ic = t => String(t).replace(/[\\,;]/g, m => '\\' + m).replace(/\n/g, '\\n'), stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TLC Songs Book//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', `UID:${e.start}-tlc@songsbook`, `DTSTAMP:${stamp}`, `DTSTART:${e.start}`, `DTEND:${e.end}`, `SUMMARY:${ic(NOTICE.title + " · The Lord's Church")}`, `LOCATION:${ic(e.loc)}`, `DESCRIPTION:${ic(NOTICE.text)}`,
    'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', `DESCRIPTION:${ic('Tomorrow: ' + NOTICE.title)}`, 'END:VALARM', 'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', `DESCRIPTION:${ic(NOTICE.title + ' starts in 2 hours')}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), a = document.createElement('a');
  a.href = url; a.download = 'harvest-festival.ics'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Opening your calendar — you will get reminders 🔔');
}

/* ---------- clicks for all the features above ---------- */
document.addEventListener('click', e => {
  const r = e.target.closest('.vref');
  if (r) { e.preventDefault(); openRef(r.dataset.b, +r.dataset.c, r.dataset.v); return; }
  const vd = e.target.closest('[data-vd]');
  if (vd) {
    if (vd.dataset.vd === 'lang') { LS.s('blang', LS.g('blang', 'te') === 'te' ? 'en' : 'te'); wireVod(); }
    else shareVerseCard();
    return;
  }
  const pl = e.target.closest('[data-pl]');
  if (pl) {
    const id = pl.dataset.pid, day = +pl.dataset.day, st = planSt(), me = st[id] || (st[id] = { start: ymd(new Date()), done: [] }), p = PLANS.find(x => x.id === id);
    const had = me.done.includes(day); me.done = had ? me.done.filter(x => x !== day) : [...me.done, day]; LS.s('plans', st);
    toast(had ? 'Day ' + day + ' reopened' : me.done.length === p.days.length ? '🎉 Plan complete! Glory to God' : 'Day ' + day + ' done ✓');
    const t = '#/plan/' + id; if (location.hash === t) render(); else location.hash = t;
    return;
  }
  const sn = e.target.closest('[data-sn]');
  if (sn) {
    const t = $('#sntx'); if (!t) return;
    const w = weeks.find(x => x.date === t.dataset.d), txt = `Sermon notes${w && w.sermon ? ' — ' + w.sermon : ''} (${t.dataset.d})\n\n${t.value}`;
    if (sn.dataset.sn === 'clear') { if (t.value.trim() && confirm('Clear your notes for this sermon?')) { t.value = ''; delete snotes[t.dataset.d]; LS.s('snotes', snotes); $('#snst').textContent = ''; } }
    else if (!t.value.trim()) toast('Write something first');
    else if (sn.dataset.sn === 'copy') navigator.clipboard.writeText(txt).then(() => toast('Copied'), () => prompt('Copy this', txt));
    else shareText('Sermon notes', txt, '');
    return;
  }
  const se = e.target.closest('[data-se]');
  if (se) {
    const act = se.dataset.se, i = +se.dataset.i;
    if (act === 'new') { const s = { id: Date.now().toString(36), name: '', ids: [], ts: Date.now() }; sets.unshift(s); saveSets(); location.hash = '#/sets/' + s.id; return; }
    if (act === 'playshared') { playSet(setSongs(sharedSet ? sharedSet.ids : [])); return; }
    if (act === 'saveshared') { if (sharedSet) { sets.unshift({ id: Date.now().toString(36), name: sharedSet.name, ids: sharedSet.ids.slice(), ts: Date.now() }); saveSets(); toast('Saved to My setlists'); } return; }
    if (!curSet) return;
    if (act === 'add') { if (!curSet.ids.includes(se.dataset.id)) { curSet.ids.push(se.dataset.id); saveSets(); toast('Added'); } else { curSet.ids = curSet.ids.filter(x => x !== se.dataset.id); saveSets(); } sedList(); sedSearch(); }
    else if (act === 'up' && i > 0) { [curSet.ids[i - 1], curSet.ids[i]] = [curSet.ids[i], curSet.ids[i - 1]]; saveSets(); sedList(); }
    else if (act === 'dn' && i < curSet.ids.length - 1) { [curSet.ids[i + 1], curSet.ids[i]] = [curSet.ids[i], curSet.ids[i + 1]]; saveSets(); sedList(); }
    else if (act === 'rm') { curSet.ids.splice(i, 1); saveSets(); sedList(); sedSearch(); }
    else if (act === 'play') playSet(setSongs(curSet.ids));
    else if (act === 'share') { if (!curSet.ids.length) { toast('Add songs first'); return; } const nm = curSet.name || 'Setlist', url = location.origin + location.pathname + '#/set/' + curSet.ids.join(',') + '/' + encodeURIComponent(nm); shareText(nm, `${nm} — ${curSet.ids.length} songs. Open in TLC Songs Book:`, url); }
    else if (act === 'del') { if (confirm('Delete this setlist?')) { sets = sets.filter(x => x.id !== curSet.id); saveSets(); curSet = null; location.hash = '#/sets'; } }
  }
});

/* ---------- Santa on the Christmas banner: tap him and the church notice pops up ---------- */
const NOTICE = {   // change these (and replace notice.jpg) for the next announcement
  img: 'notice.jpg', title: 'Thanksgiving Harvest Festival', until: '2026-12-14', event: { start: '20261213T180000', end: '20261213T203000', loc: 'Om Convention, Near D-Mart, Anand Mall, Narsingi' },   // after this date Santa just says Merry Christmas
  text: "Thanksgiving Harvest Festival · 13 Dec, 6 pm · Om Convention, near D-Mart, Anand Mall, Narsingi. Join The Lord's Church!"
};
let santaSeen = false;
const SANTA = '<svg viewBox="0 0 64 76" width="56" height="66" aria-hidden="true"><ellipse cx="32" cy="74" rx="17" ry="2.6" fill="rgba(0,0,0,.28)"/><g class="sn-leg lb"><rect x="23" y="52" width="9" height="15" rx="3.5" fill="#a3262b"/><rect x="21" y="64" width="14" height="8" rx="3.5" fill="#1b1b1b"/></g><g class="sn-leg la"><rect x="33" y="52" width="9" height="15" rx="3.5" fill="#d6403a"/><rect x="31" y="64" width="14" height="8" rx="3.5" fill="#1b1b1b"/></g><g class="sn-body"><circle cx="13" cy="42" r="10" fill="#b98a4a"/><path d="M8 33q5-6 10 0" stroke="#7a5526" stroke-width="2.2" fill="none" stroke-linecap="round"/><rect x="20" y="28" width="26" height="29" rx="9" fill="#d6403a"/><rect x="31" y="29" width="4" height="22" fill="#fff" opacity=".92"/><rect x="20" y="48" width="26" height="4.5" fill="#161616"/><rect x="30" y="47.4" width="6" height="5.8" rx="1.2" fill="#f3c94d"/><rect x="19" y="53" width="28" height="5.5" rx="2.7" fill="#fff"/><g class="sn-arm"><rect x="35" y="31" width="7" height="16" rx="3.5" fill="#b92f2f"/><circle cx="38.5" cy="48" r="3.6" fill="#fff"/></g><circle cx="34" cy="21" r="9.5" fill="#f5c9a2"/><path d="M24.5 22Q26 37 34 37Q42 37 43.5 22Q34 28.5 24.5 22Z" fill="#fff"/><circle cx="38.5" cy="19.5" r="1.5" fill="#222"/><circle cx="41" cy="22.5" r="2" fill="#e58a7b"/><path d="M24 14C24.5 5 33 1.5 40.5 4C46.5 6 50 11 51 16L24 16Z" fill="#d6403a"/><rect x="22.5" y="12.5" width="25" height="6" rx="3" fill="#fff"/><circle cx="52" cy="16" r="3.8" fill="#fff"/></g></svg>';
function openNotice() {
  if ($('.ntc')) return;
  if (new Date() >= new Date(NOTICE.until + 'T00:00:00')) { toast('Merry Christmas! 🎄 God bless you'); return; }
  const el = document.createElement('div'); el.className = 'ntc';
  el.innerHTML = `<div class="ntc-card" role="dialog" aria-modal="true" aria-label="${esc(NOTICE.title)}"><div class="ntc-h"><span class="ntc-b" aria-hidden="true">🔔</span><div><b>${esc(NOTICE.title)}</b><small>The Lord's Church · New notice</small></div><button type="button" data-n="x" aria-label="Close">✕</button></div><div class="ntc-i"><img src="${esc(NOTICE.img)}" alt="${esc(NOTICE.title)}"></div><div class="ntc-a"><button type="button" data-n="cal">📅 Remind me</button><button type="button" data-n="share">↗ Share</button><button type="button" class="pri" data-n="x">Close</button></div></div>`;
  document.body.append(el); document.documentElement.classList.add('ntc-open');
  const img = $('img', el); img.onerror = () => { const p = document.createElement('p'); p.className = 'bmsg'; p.textContent = NOTICE.text; img.replaceWith(p); };
  const shut = () => { el.remove(); document.documentElement.classList.remove('ntc-open'); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') shut(); };
  document.addEventListener('keydown', onKey);
  el.onclick = async e => {
    const b = e.target.closest('[data-n]');
    if (e.target === el || (b && b.dataset.n === 'x')) { shut(); return; }
    if (b && b.dataset.n === 'cal') { addToCalendar(); return; }
    if (b && b.dataset.n === 'share') {
      const t = NOTICE.text + '\n' + location.origin + location.pathname;
      try { if (navigator.share) { await navigator.share({ title: NOTICE.title, text: t }); return; } } catch (err) { if (err.name === 'AbortError') return; }
      try { await navigator.clipboard.writeText(t); toast('Copied — paste it anywhere'); } catch { prompt('Copy this', t); }
    }
  };
  if (navigator.vibrate) navigator.vibrate([18, 40, 18]);
}
document.addEventListener('click', e => { if (e.target.closest('.santa')) { santaSeen = true; document.querySelectorAll('.santa').forEach(x => x.classList.add('seen')); openNotice(); } });

/* ---------- Christmas season: falling snow, smooth page transitions ---------- */
function startSnow() {
  if (!document.documentElement.classList.contains('xm') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.createElement('canvas'); cv.id = 'snow'; cv.setAttribute('aria-hidden', 'true'); document.body.prepend(cv);
  const cx = cv.getContext('2d'); let W = 0, H = 0, fl = [], raf = 0, t = 0;
  const mk = (top) => ({ x: Math.random() * W, y: top ? -10 : Math.random() * H, r: .8 + Math.random() * 2.2, s: .35 + Math.random() * .9, d: Math.random() * 6 });
  const size = () => { W = cv.width = innerWidth; H = cv.height = innerHeight; fl = Array.from({ length: W < 600 ? 22 : 44 }, () => mk(false)); };
  const loop = () => {
    t++; cx.clearRect(0, 0, W, H);
    cx.fillStyle = document.documentElement.dataset.theme === 'light' ? 'rgba(110,140,160,.55)' : 'rgba(255,255,255,.62)';
    for (const f of fl) {
      f.y += f.s; f.x += Math.sin(t / 55 + f.d) * .45;
      if (f.y > H + 6) Object.assign(f, mk(true));
      cx.beginPath(); cx.arc(f.x, f.y, f.r, 0, 6.283); cx.fill();
    }
    raf = requestAnimationFrame(loop);
  };
  size(); loop();
  addEventListener('resize', size);
  document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); if (!document.hidden) loop(); });   // no battery use while the app is in the background
}
addEventListener('scroll', () => { const h = $('.top'); if (h) h.classList.toggle('stuck', scrollY > 8); }, { passive: true });
document.addEventListener('click', e => { if (e.target.closest('.nav a, .fav, .chip, .qa a') && navigator.vibrate) navigator.vibrate(6); });

/* ---------- views ---------- */
const views = {
  home() {
    const w = weeks[0], xm = document.documentElement.classList.contains('xm');
    return `<section class="xm-hero"><span class="xm-ico" aria-hidden="true">${xm ? TREE : ic('music')}</span><div class="xm-t"><b>${xm ? 'Merry Christmas' : 'TLC Songs Book'}</b></div><button id="vtoggle" class="vlink" type="button" aria-expanded="false" aria-controls="vwrap">${ic('play')} Watch video</button>${xm ? `<div class="xm-lane"><button class="santa${santaSeen ? ' seen' : ''}" type="button" aria-label="Santa has a message for you. Tap to open it"><span class="sn-bubble">Tap me! 🎁</span><span class="sn-flip">${SANTA}</span></button></div>` : ''}</section>
<div id="vwrap" class="vwrap" inert><div class="vin"><video id="wcv" controls playsinline preload="none" poster="wc-video-poster.jpeg" data-src="wc-video.mp4" aria-label="The Lord's Church video"></video><div class="vfoot"><button id="vhide" class="vlink" type="button">Hide video ✕</button></div></div></div>
<a href="#/search" class="sb sb-home" aria-label="Search songs">${ic('search')}<span style="color:var(--mut);font-size:17px">Search songs, artists...</span></a>
${vodHtml()}
<div class="fabs"><a class="fab fab-p" href="#/prayer" aria-label="Prayer request">${ic('prayer')}<span class="lb">Prayer</span></a><a class="fab fab-s" href="#/search" aria-label="All songs">${ic('music')}<span class="lb">All Songs</span></a></div>
${w ? weekHtml(w, true, true) : empty('♪', 'No Sunday list yet', 'Open the Songs tab to browse every song.')}
<div class="more">${weeks.length > 1 ? '<a href="#/weeks">Past Sundays →</a>' : ''}<a href="#/sets">Setlists →</a><a href="#/plans">Reading plans →</a></div>`;
  },
  weeks() {
    return `<h2 style="margin-top:28px">Past Sundays</h2>` + (weeks.length ? weeks.map(w => `<a class="wk-c" href="#/week/${esc(w.date)}"><b>${esc(fmtDate(w.date))}</b><small>${esc(w.sermon || w.title || 'Sunday Worship')}</small><i>${w.list.length} songs</i></a>`).join('') : empty('◷', 'Nothing here yet', 'Sunday sheets will be listed here.'));
  },
  week(d) {
    const w = weeks.find(x => x.date === d);
    return w ? `<a class="back" href="#/weeks">← Past Sundays</a>` + weekHtml(w, w === weeks[0]) : empty('♪', 'Sunday not found', '<a href="#/" style="color:var(--ac)">Back to home</a>');
  },
  sermon(d) {
    setTimeout(wireNotes);
    const withS = weeks.filter(w => w.sermon || w.summary || w.points.length);
    const head = (w, latest) => sermonCard(w, latest, true) + sermonHtml(w) + notesHtml(w) + `<div class="more"><a href="#/week/${esc(w.date)}">Songs of that Sunday →</a></div>`;
    if (d) { const w = withS.find(x => x.date === d); return w ? `<a class="back" href="#/sermon">← All messages</a>` + head(w, w === withS[0]) : empty('✝', 'Message not found', '<a href="#/sermon" style="color:var(--ac)">Back to messages</a>'); }
    if (!withS.length) return `<h2 style="margin-top:28px">Sermon</h2>` + empty('✝', 'No message summary yet', 'The sermon summary and key points will appear here after each Sunday.');
    const [w, ...past] = withS;
    return head(w, true) + (past.length ? `<h2>Previous messages <small>${past.length}</small></h2>` + past.map(p => `<a class="wk-c" href="#/sermon/${esc(p.date)}"><b>${esc(p.sermon || 'Sermon message')}</b><small>${esc(fmtDate(p.date))}${p.speaker ? ' · ' + esc(p.speaker) : ''}</small><i>${p.points.length ? p.points.length + ' key points' : 'Summary'}</i></a>`).join('') : '');
  },
  prayer() {
    setTimeout(wirePrayer);
    return `<a class="back" href="#/">← Home</a><h2 style="margin-top:8px">Prayer Request</h2>
<p class="pr-lead">Share what is on your heart. Our prayer team will pray for you.</p>
<form class="pr-f" id="pf" novalidate>
<label>Your name<input name="n" maxlength="40" autocomplete="name" value="${esc(user ? user.username : '')}" required></label>
<label>Phone <small>(optional, so the pastor can reach you)</small><input name="p" type="tel" inputmode="numeric" maxlength="15" autocomplete="tel" value="${esc((user && user.phone) || '')}"></label>
<div class="pr-k">Category</div><div class="chips" id="pcats">${PCATS.map(c => `<button type="button" class="chip${c === pcat ? ' on' : ''}" data-pc="${c}">${c}</button>`).join('')}</div>
<label>Your prayer request<textarea name="t" maxlength="800" placeholder="Write your request here…" required></textarea></label>
<label class="pr-chk"><input type="checkbox" name="a"><span>Keep my name private (only the prayer team will see it)</span></label>
<p class="pr-err" id="perr" role="alert"></p><button class="pr-go" type="submit">Send Prayer Request 🙏</button></form>
<h2>Your requests <small id="pcount"></small></h2><div id="plist"></div>`;
  },
  plans() {
    const st = planSt();
    return `<a class="back" href="#/bible">← Bible</a><h2 style="margin-top:8px">Reading Plans</h2><p class="pr-lead">Read a little every day and tick it off. Your progress is saved on this phone.</p>` + PLANS.map(p => { const n = ((st[p.id] || {}).done || []).length, pct = Math.round(n / p.days.length * 100); return `<a class="pl-c" href="#/plan/${p.id}">${ring(pct)}<div><b>${esc(p.name)}</b><small>${esc(p.desc)}</small><i>${n ? `${n} of ${p.days.length} days` : 'Tap to start'}</i></div></a>`; }).join('');
  },
  plan(id, d) {
    const p = PLANS.find(x => x.id === id);
    if (!p) return empty('📖', 'Plan not found', '<a href="#/plans" style="color:var(--ac)">Back to reading plans</a>');
    const lang = LS.g('blang', 'te'), N = p.days.length, done = new Set(((planSt()[id] || {}).done) || []), nxt = p.days.findIndex((_, i) => !done.has(i + 1)) + 1;
    const cur = Math.min(N, Math.max(1, parseInt(d, 10) || nxt || N)), pct = Math.round(done.size / N * 100), isDone = done.has(cur);
    return `<a class="back" href="#/plans">← Reading plans</a>
<div class="pl-top">${ring(pct)}<div><h2 style="margin:0">${esc(p.name)}</h2><small>${done.size} of ${N} days${done.size === N ? ' · 🎉 Complete' : ''}</small></div></div>
<section class="pl-day${isDone ? ' ok' : ''}"><small class="wk-k">${!d && nxt === cur ? 'UP NEXT' : 'DAY ' + cur + ' OF ' + N}</small><h3>Day ${cur}</h3><div class="pl-rs">${dayChips(p.days[cur - 1], lang)}</div><button type="button" class="pr-go" data-pl="done" data-pid="${p.id}" data-day="${cur}">${isDone ? '↺ Mark as not read' : '✓ Mark day ' + cur + ' as read'}</button></section>
<div class="bk-h">ALL DAYS</div><div class="pl-g">${p.days.map((_, i) => `<a href="#/plan/${p.id}/${i + 1}" class="pl-d${done.has(i + 1) ? ' on' : ''}${i + 1 === cur ? ' cur' : ''}" aria-label="Day ${i + 1}${done.has(i + 1) ? ', read' : ''}">${i + 1}</a>`).join('')}</div>`;
  },
  sets(id) {
    if (!id) return `<a class="back" href="#/search">← Songs</a><h2 style="margin-top:8px">Setlists</h2><p class="pr-lead">Put songs in order for your worship team, then share one link.</p><button class="pr-go" type="button" data-se="new" style="width:100%;max-width:560px">＋ New setlist</button><div style="margin-top:16px">${sets.map(x => `<a class="wk-c" href="#/sets/${esc(x.id)}"><b>${esc(x.name || 'Untitled setlist')}</b><small>${x.ids.length} ${x.ids.length === 1 ? 'song' : 'songs'}</small></a>`).join('')}</div>`;
    const s = sets.find(x => x.id === id);
    if (!s) return empty('♪', 'Setlist not found', '<a href="#/sets" style="color:var(--ac)">Back to setlists</a>');
    curSet = s; activeSet = setSongs(s.ids);
    setTimeout(() => { sedList(); sedSearch(); const q = $('#sq'); if (q) q.oninput = sedSearch; const n = $('#sname'); if (n) n.oninput = () => { s.name = n.value; saveSets(); }; });
    return `<a class="back" href="#/sets">← Setlists</a>
<input class="set-name" id="sname" maxlength="40" placeholder="Setlist name, e.g. Sunday 14 Dec" value="${esc(s.name)}" aria-label="Setlist name">
<div class="set-a"><button type="button" class="pri" data-se="play">▶ Play</button><button type="button" data-se="share">↗ Share link</button><button type="button" data-se="del">Delete</button></div>
<h2>Songs <small id="scount"></small></h2><div id="slist"></div>
<h2>Add songs</h2><label class="sb" style="max-width:none">${ic('search')}<input id="sq" type="search" autocomplete="off" placeholder="Search a song to add…" aria-label="Search songs to add"></label><div id="sres"></div>`;
  },
  set(ids, name) {
    const list = setSongs(String(ids || '').split(',').filter(Boolean)); activeSet = list; sharedSet = { name: name || 'Setlist', ids: list.map(x => x.id) };
    return `<a class="back" href="#/search">← Songs</a><small class="wk-k" style="margin-top:14px">SETLIST</small><h2 style="margin-top:6px">${esc(name || 'Setlist')} <small>${list.length} ${list.length === 1 ? 'song' : 'songs'}</small></h2>
<div class="set-a"><button type="button" class="pri" data-se="playshared">▶ Play in worship mode</button><button type="button" data-se="saveshared">＋ Save to my setlists</button></div>${list.length ? grid(list) : empty('♪', 'No songs found', 'These songs are not in this app yet.')}`;
  },
  search() {
    return `<div style="padding-top:24px">${searchBox('')}</div><div class="more" style="margin-top:6px"><a href="#/sets">Setlists for worship team →</a></div><div id="res"></div>`;
  },
  favs() {
    const a = favs.map(i => by[i]).filter(Boolean);
    return `<h2 style="margin-top:28px">Your Favorites</h2>` + (a.length ? grid(a) : empty('♡', 'No favorites yet', 'Tap the heart on any song and it will be saved here — even offline.'));
  },
  bible(id, c, v) {
    const lang = LS.g('blang', 'te'), b = BK[id];
    if (!b) {   // book list
      const last = LS.g('blast', null), lb = last && BK[last[0]];
      const sec = (t, a) => `<div class="bk-h">${t}</div><div class="bks">${a.map(x => `<a class="bk" href="#/bible/${x.id}">${esc(x.te)}<small>${esc(x.en)}</small></a>`).join('')}</div>`;
      return `<h2 style="margin-top:28px">Bible</h2><a class="bcont" href="#/plans"><small>READING PLANS</small><b>Read a little every day</b></a>${lb ? `<a class="bcont" href="#/bible/${last[0]}/${last[1]}"><small>CONTINUE READING</small><b>${esc(lb.te)} ${last[1]}</b></a>` : ''}${sec('OLD TESTAMENT', BOOKS.slice(0, 39))}${sec('NEW TESTAMENT', BOOKS.slice(39))}<p class="bmsg" style="font-size:12px">Telugu: Indian Revised Version © Bridge Connectivity Solutions, CC BY-SA 4.0. English: World English Bible (public domain).</p>`;
    }
    const n = parseInt(c, 10);
    if (!n || n < 1 || n > b.n) {   // chapter grid
      return `<a class="back" href="#/bible">← All books</a><h2 style="margin-top:8px">${esc(b.te)} <small>${esc(b.en)}</small></h2><div class="chs">${Array.from({ length: b.n }, (_, i) => `<a class="bch" href="#/bible/${id}/${i + 1}">${i + 1}</a>`).join('')}</div>`;
    }
    LS.s('blast', [id, n]);   // reader
    bref = v ? { id, c: n, a: parseInt(v, 10) || 1, z: parseInt(String(v).split('-')[1], 10) || parseInt(v, 10) || 1 } : null;
    setTimeout(() => {
      loadChapter(id, n, lang);
      document.querySelectorAll('.tabs [data-bl]').forEach(x => x.onclick = () => {
        LS.s('blang', x.dataset.bl);
        document.querySelectorAll('.tabs [data-bl]').forEach(y => y.classList.toggle('on', y === x));
        const bv = $('#bv'); if (bv) bv.innerHTML = '<div class="bmsg">Loading…</div>';
        loadChapter(id, n, x.dataset.bl);
        const bt = $('#bt'); if (bt) bt.textContent = bName(b, x.dataset.bl) + ' ' + n;
      });
    });
    return `<div class="rh"><a class="ib" href="#/bible/${id}" aria-label="Chapters">←</a><div class="t"><h1 id="bt">${esc(bName(b, lang))} ${n}</h1></div></div>
<div class="tabs" role="tablist"><button data-bl="te" role="tab" class="${lang === 'te' ? 'on' : ''}">తెలుగు</button><button data-bl="en" role="tab" class="${lang === 'en' ? 'on' : ''}">English</button></div>
<div class="bv" id="bv"><div class="bmsg">Loading…</div></div><div class="bbar" id="bbar" hidden></div>${bibleNav(id, n)}`;
  },
  song(id) {
    const s = by[id];
    if (!s) return empty('♪', 'Song not found', '<a href="#/" style="color:var(--ac)">Back to home</a>');
    const keys = Object.keys(s.lyrics);
    const sib = contextList(id), si = sib.findIndex(x => x.id === id), pv = sib[si - 1], nx = sib[si + 1];
    let k = LS.g('lang', keys[0]); if (!keys.includes(k)) k = keys[0];
    const body = k => s.lyrics[k].split(/\n\s*\n/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
    setTimeout(() => {
      const ly = $('#ly');
      document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { LS.s('lang', b.dataset.k); ly.innerHTML = body(b.dataset.k); document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b)); });
    });
    return `<div class="rh"><button class="ib" onclick="history.length>1?history.back():location.hash='#/'" aria-label="Back">←</button><div class="t"><h1>${esc(s.title)}</h1><small>${esc(s.artist)}</small></div>${favBtn(id).replace('class="fav', 'class="ib fav').replace(/position:absolute/, '')}</div>
${keys.length > 1 ? `<div class="tabs" role="tablist">${keys.map(x => `<button data-k="${x}" role="tab" class="${x === k ? 'on' : ''}">${LABEL[x] || x}</button>`).join('')}</div>` : ''}
<div class="ly" id="ly">${body(k)}</div>
<nav class="pn" aria-label="Next and previous song">${pv ? `<a href="#/song/${pv.id}">← ${esc(pv.title)}</a>` : '<span></span>'}${nx ? `<a href="#/song/${nx.id}">${esc(nx.title)} →</a>` : ''}</nav>`;
  }
};

/* ---------- search wiring ---------- */
function wireSearch() {
  const q = $('#q'); if (!q) return;
  const res = $('#res');
  const run = () => {
    const v = q.value.trim();
    const sb = $('.sb'); const c = $('#clr');
    if (v && !c) sb.insertAdjacentHTML('beforeend', '<button id="clr" aria-label="Clear search">✕</button>');
    if (!v && c) c.remove();
    if (!v) {
      const tags = [...new Set(songs.flatMap(s => [s.category, ...(s.tags || [])]))].slice(0, 12);
      const all = [...songs].sort((a, b) => a.title.localeCompare(b.title));
      res.innerHTML = `<div class="chips" aria-label="Suggestions">${tags.map(t => `<button class="chip" data-s="${esc(t)}">${esc(t)}</button>`).join('')}</div><h2>All songs <small>${all.length}</small></h2>${grid(all)}`;
      return;
    }
    const r = search(v);
    res.innerHTML = r.length ? `<h2>${r.length} result${r.length > 1 ? 's' : ''}</h2>${grid(r)}` : empty('🎧', 'No matches found', 'Try a different title, artist or word.');
  };
  q.addEventListener('input', run); run(); q.focus({ preventScroll: true });
}
document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (g) { const t = document.getElementById(g.dataset.goto); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
document.addEventListener('click', e => {
  const f = e.target.closest('[data-fav]'); if (f) { e.preventDefault(); toggleFav(f.dataset.fav); return; }
  const c = e.target.closest('#clr'); if (c) { const q = $('#q'); q.value = ''; q.dispatchEvent(new Event('input')); q.focus(); return; }
  const ch = e.target.closest('[data-s]'); if (ch) { const q = $('#q'); q.value = ch.dataset.s; q.dispatchEvent(new Event('input')); }
});

/* ---------- router ---------- */
function render() {
  try { renderPage(); }
  catch (e) {
    console.error(e);
    main.innerHTML = empty('⚠', 'This page could not open', `<small style="opacity:.7">${esc((e && e.message) || e)}</small><br><br><a href="#/" style="color:var(--ac)">Back to home</a>`);
  }
}
function renderPage() {
  const [, r = '', id, id2, id3] = location.hash.slice(1).split('/');
  const name = r || 'home';
  document.documentElement.dataset.route = name;
  bctx = null; document.querySelectorAll('.bsheet,.ntc').forEach(x => x.remove()); document.documentElement.classList.remove('ntc-open');
  const v = views[name] || views.home;
  main.style.animation = 'none'; main.offsetHeight; main.style.animation = '';
  if (name !== 'song' && name !== 'sets' && name !== 'set') activeSet = null;
  main.innerHTML = v(id ? decodeURIComponent(id) : undefined, id2 ? decodeURIComponent(id2) : undefined, id3 ? decodeURIComponent(id3) : undefined);
  const tab = { song: 'home', week: 'home', weeks: 'home', prayer: 'home', plans: 'bible', plan: 'bible', sets: 'search', set: 'search' }[name] || name;
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.r === tab));
  $('#prog').style.width = 0;
  if (name !== 'search' || !$('#q')) window.scrollTo({ top: 0, behavior: 'instant' });
  if (name === 'search') wireSearch();
  if (name === 'home') { wireVideo(); wireVod(); }
  renderGreet();
}
function route() {
  let done = false;
  const run = () => { if (!done) { done = true; render(); } };
  if (document.startViewTransition && document.visibilityState === 'visible' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    try { document.startViewTransition(run).finished.catch(() => {}); } catch { run(); }
    setTimeout(run, 350);   // safety: never leave the page on the loading skeleton
  } else run();
}
addEventListener('scroll', () => {
  if (!location.hash.startsWith('#/song/') && !location.hash.startsWith('#/bible/')) return;
  const h = document.documentElement; const m = h.scrollHeight - innerHeight;
  $('#prog').style.width = (m > 0 ? Math.min(100, scrollY / m * 100) : 0) + '%';
}, { passive: true });
addEventListener('hashchange', route);

/* ---------- theme, share, install, offline ---------- */
$('#theme').onclick = () => {   // extras.js replaces this with the palette picker
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t; LS.s('theme', t);
};
$('#share').onclick = async () => {
  const url = location.origin + location.pathname;
  const data = { title: 'TLC Songs Book', text: "TLC Songs Book — The Lord's Church lyrics that work offline.", url };
  try { if (navigator.share) { await navigator.share(data); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied — send it to a friend'); } catch { prompt('Copy this link', url); }
};
let dip; addEventListener('beforeinstallprompt', e => { e.preventDefault(); dip = e; $('#inst').hidden = false; });
$('#inst').onclick = async () => { if (!dip) return; dip.prompt(); await dip.userChoice; dip = null; $('#inst').hidden = true; };
const net = () => { $('#off').hidden = navigator.onLine; };
addEventListener('online', net); addEventListener('offline', net); net();

/* ---------- sign-in (Google Sheet via Apps Script) + greeting ---------- */
const API = (window.WC_API || '').trim();   // your Apps Script link (set in Vercel as WC_API_URL)
let user = LS.g('user', null);
const hello = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
let music = null;
const isPlaying = () => !!music && !music.paused;
const DISC = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="1.4"/><circle cx="12" cy="12" r="6.6" fill="none" stroke="currentColor" stroke-width=".8" opacity=".6"/><path d="M12 3.4a8.6 8.6 0 0 1 6.1 2.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="12" cy="12" r="3.1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="var(--bg)"/></svg>';
function syncDisc() { const b = $('#disc'); if (!b) return; const on = isPlaying(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Pause music' : 'Play music'); }
const MUSIC_FILES = ['music.mp3', 'music.m4a', 'music.mpeg'];   // the first one that exists and plays is used
let mIdx = 0;
function makeMusic() {
  const a = new Audio(MUSIC_FILES[mIdx]); a.loop = true; a.volume = .7; a.preload = 'none';
  a.addEventListener('play', syncDisc); a.addEventListener('pause', syncDisc);
  a.addEventListener('error', async () => {
    if (music !== a) return;
    if (mIdx < MUSIC_FILES.length - 1) { mIdx++; music = makeMusic(); music.play().catch(() => {}); return; }   // try the next file name
    mIdx = 0; music = null; syncDisc();
    const found = (await Promise.all(MUSIC_FILES.map(f => fetch(f, { method: 'HEAD' }).then(r => r.ok).catch(() => false)))).some(Boolean);
    toast(found ? "This music file can't be played on phones. Please use an MP3 file." : 'Music file not found. Upload music.mp3');
  });
  return a;
}
function toggleMusic() {
  if (!music) {
    music = makeMusic();
    try { navigator.mediaSession && (navigator.mediaSession.metadata = new MediaMetadata({ title: 'Worship music', artist: "The Lord's Church", artwork: [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] })); } catch {}
  }
  if (music.paused) music.play().then(() => toast('♪ Worship music on')).catch(e => { if (e && e.name === 'NotAllowedError') toast('Tap the disc again to play'); });   // other errors are reported by the "error" handler above
  else music.pause();
}
document.addEventListener('click', e => { if (e.target.closest('#disc')) toggleMusic(); });
function renderGreet() {
  const g = $('#greet'); if (!g) return;
  if (!user) { g.hidden = true; return; }
  g.hidden = false;
  g.innerHTML = `<div><small class="g-k">${hello()}</small><b>${esc(user.username)}</b><span>Praise the Lord 🙏</span></div><div class="gb"><button id="disc" class="disc${isPlaying() ? ' on' : ''}" type="button" aria-pressed="${isPlaying()}" aria-label="${isPlaying() ? 'Pause music' : 'Play music'}">${DISC}</button><button id="out" type="button" aria-label="Sign out">${ic('out')}</button></div>`;
}
async function signInSheet(d, tries = 2) {
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 25000);
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(d), signal: ac.signal });
    try { return await r.json(); } catch { return { ok: false, error: 'server' }; }
  } catch (e) {
    if (tries > 1 && e.name !== 'AbortError') { await new Promise(res => setTimeout(res, 1500)); return signInSheet(d, tries - 1); }   // one quiet retry
    return { ok: false, error: e.name === 'AbortError' ? 'timeout' : (navigator.onLine ? 'network' : 'offline') };
  } finally { clearTimeout(tm); }
}
async function signIn(d) {
  if (!API) return { ok: true, username: d.username, local: true };    // not configured = local test mode only
  if (!navigator.onLine) return { ok: false, error: 'offline' };
  return signInSheet(d);
}
const MSG = {
  invalid: 'Please check your details.',
  invalid_name: 'Please enter your name (at least 2 letters).',
  invalid_phone: 'Please enter a valid 10-digit phone number.',
  invalid_email: 'Please enter a valid email address.',
  offline: 'No internet connection. Please turn on Wi-Fi or mobile data and try again.',
  network: 'Network problem. Please check your internet connection (Wi-Fi or mobile data) and try again.',
  timeout: 'Your connection is slow. Please wait a moment and try again.',
  server: 'Our server is busy right now. Please try again in a minute.'
};
addEventListener('online', () => { const e = $('#login .err'); if (e) e.textContent = ''; });
function showLogin() {
  if ($('#login')) return;
  const el = document.createElement('div'); el.id = 'login';
  el.innerHTML = `<form class="lg" novalidate><img src="lords-church.png" alt=""><h1>Welcome</h1><p class="lead">Praise the Lord! Sign in once to open TLC Songs Book.</p>
<label>Username<input name="u" autocomplete="username" maxlength="40" required></label>
<label>Phone number<input name="p" type="tel" inputmode="numeric" autocomplete="tel" maxlength="15" placeholder="10-digit mobile number" required></label>
<label>Email<input name="e" type="email" inputmode="email" autocomplete="email" maxlength="80" placeholder="you@example.com" required></label>
<p class="err" role="alert"></p><button class="go" type="submit">Continue</button></form>`;
  document.body.append(el);
  const f = $('form', el), err = $('.err', el), go = $('.go', el);
  f.onsubmit = async e => {
    e.preventDefault();
    const v = n => f.elements[n].value.trim();
    const d = { username: v('u'), phone: v('p').replace(/\D/g, '').slice(-10), email: v('e').toLowerCase() };
    if (d.username.length < 2) return err.textContent = 'Enter your name.';
    if (d.phone.length < 10) return err.textContent = 'Enter a valid 10-digit phone number.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) return err.textContent = 'Enter a valid email address.';
    err.textContent = ''; go.disabled = true; go.textContent = 'Please wait…';
    const r = await signIn(d);
    if (!r.ok) { err.textContent = MSG[r.error] || MSG.server; go.disabled = false; go.textContent = 'Continue'; return; }
    user = { username: r.username || d.username, phone: d.phone }; LS.s('user', user);
    el.remove(); renderGreet(); toast('Praise the Lord, ' + user.username + '!');
  };
}
document.addEventListener('click', e => { if (e.target.id === 'out' && confirm('Sign out from this device?')) { user = null; LS.s('user', null); renderGreet(); showLogin(); } });
setInterval(renderGreet, 300000);

/* ---------- splash ---------- */
let ready; const loaded = new Promise(r => ready = r);
const sp = $('#splash');
if (sp && !document.documentElement.classList.contains('nosplash')) {
  document.documentElement.classList.add('ready');
  const hide = () => { sp.classList.add('out'); setTimeout(() => sp.remove(), 900); try { sessionStorage.setItem('wc26_splash', 1); } catch {} };
  sp.onclick = hide; setTimeout(() => loaded.then(hide), 2600);
}
/* ---------- boot ---------- */
if (!user) showLogin(); else renderGreet();
loadSongs().then(loadWeeks).then(route).finally(ready).catch(e => { const why = esc((e && e.message) || 'unknown error'); main.innerHTML = location.protocol === 'file:' ? empty('♪', 'Start a local server', 'This page was opened as a file. Run <code>python -m http.server 8000</code> in this folder, then open http://localhost:8000') : empty('♪', 'Songs unavailable', 'Open this app once while online to save your library.<br><small style="opacity:.6">Reason: ' + why + '</small>'); });
if (prayers.some(p => p.st === 'pending')) setTimeout(flushPrayers, 3000);
startSnow();
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
