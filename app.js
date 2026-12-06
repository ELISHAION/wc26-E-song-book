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
const contextList = id => { for (const w of weeks) if (w.list.some(s => s.id === id)) return w.list; return songs; };   // prev / next follows the Sunday list
window.TLC = { get songs() { return songs; }, contextList };                                                              // used by extras.js (worship mode)
const fmtDate = d => { const x = new Date(d + 'T00:00:00'); return isNaN(x) ? d : x.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };

/* ---------- ui helpers ---------- */
const heart = '<svg viewBox="0 0 24 24"><path d="M12 21C5 16.5 2 13 2 9a5 5 0 0 1 10-1.5A5 5 0 0 1 22 9c0 4-3 7.5-10 12z"/></svg>';
const isFav = id => favs.includes(id);
const cover = s => `background:radial-gradient(circle at 25% 20%,hsl(45 85% 72%/.45),transparent 55%),linear-gradient(145deg,hsl(${34 + s.cover % 18} 60% 42%),hsl(${22 + s.cover % 14} 55% 15%))`;
const favBtn = id => `<button class="fav${isFav(id) ? ' on' : ''}" data-fav="${id}" aria-pressed="${isFav(id)}" aria-label="Favorite">${heart}</button>`;
const card = (s, i = 0) => `<article class="card" style="--i:${Math.min(i, 12)}"><a href="#/song/${s.id}" class="art" style="${cover(s)}" aria-hidden="true" tabindex="-1">${esc([...s.title][0])}</a><a href="#/song/${s.id}" class="meta"><b>${esc(s.title)}</b><small>${esc(s.artist)}</small><i>${esc(s.category)}</i></a>${favBtn(s.id)}</article>`;
const grid = a => `<div class="grid">${a.map((s, i) => card(s, i)).join('')}</div>`;
const empty = (em, t, d) => `<div class="empty"><span class="em" aria-hidden="true">${em}</span><b>${t}</b>${d}</div>`;
const searchBox = v => `<label class="sb"><span aria-hidden="true">⌕</span><input id="q" type="search" autocomplete="off" placeholder="Search songs, artists..." aria-label="Search songs" value="${esc(v)}">${v ? '<button id="clr" aria-label="Clear search">✕</button>' : ''}</label>`;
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
const verseHtml = v => { const o = typeof v === 'string' ? splitVerse(v) : v; return `<blockquote class="vq">${o.ref ? `<b>${esc(o.ref)}</b>` : ''}<span>${esc(o.text)}</span></blockquote>`; };
function itemsHtml(items) {
  let out = '', open = false;
  for (const it of items) {
    if (it.t === 'b') { if (!open) { out += '<ul class="sx-b">'; open = true; } out += `<li>${esc(it.text)}</li>`; continue; }
    if (open) { out += '</ul>'; open = false; }
    out += it.t === 'v' ? verseHtml(it) : it.t === 'n' ? `<div class="nt"><span aria-hidden="true">✦</span><span>${esc(it.text)}</span></div>` : `<p>${esc(it.text)}</p>`;
  }
  return out + (open ? '</ul>' : '');
}
const sectionHtml = (s, n) => `<article class="sx${s.type === 'conclusion' ? ' cl' : ''}"><div class="sx-h"><span class="sx-n" aria-hidden="true">${s.type === 'conclusion' ? '✓' : n}</span><h4>${esc(stripNo(s.title) || (s.type === 'conclusion' ? 'Conclusion' : 'Message'))}</h4></div><div class="sx-c">${itemsHtml(s.items)}</div></article>`;
function sermonHtml(w) {
  if (!hasSermon(w)) return '';
  let n = 0;
  const top = (w.speaker || w.scripture || w.summary) ? `<div class="sm"><small class="wk-k">SERMON SUMMARY</small>${(w.speaker || w.scripture) ? `<p class="sm-m">${[w.speaker, w.scripture].filter(Boolean).map(esc).join(' · ')}</p>` : ''}${w.summary ? `<div class="sm-s">${w.summary.split('\n\n').map(p => `<p>${esc(p)}</p>`).join('')}</div>` : ''}</div>` : '';
  const vs = w.verses.length ? `<div class="vs"><small class="wk-k">VERSES</small>${w.verses.map(verseHtml).join('')}</div>` : '';
  const secs = w.sections.map(s => sectionHtml(s, s.type === 'conclusion' ? 0 : ++n)).join('');
  const pts = w.points.length ? `<div class="sm"><div class="sm-p"><b>Key points</b><ol>${w.points.map(p => `<li>${esc(p)}</li>`).join('')}</ol></div></div>` : '';
  return `<div class="smw" id="smBody">${top}${vs}${secs}${pts}</div>`;
}
const weekHtml = (w, latest, noSermon) => (hasSermon(w) && !noSermon ? sermonCard(w, latest, false) : `<div class="wk"><small class="wk-k">${latest ? 'THIS SUNDAY' : 'SUNDAY SHEET'}</small><div class="wk-d">${esc(fmtDate(w.date))}</div>${w.title ? `<p class="wk-t">${esc(w.title)}</p>` : ''}</div>`)
+ `\n<h2>${latest ? 'Songs for this Sunday' : 'Songs'} <small>${w.list.length} ${w.list.length === 1 ? 'song' : 'songs'}</small></h2>${w.list.length ? grid(w.list) : empty('♪', 'Song list coming soon', 'The songs for this Sunday will appear here.')}`;

function wireVideo() {
  const t = $('#vtoggle'), w = $('#vwrap'), v = $('#wcv'); if (!t || !w || !v) return;
  const set = open => {
    w.classList.toggle('open', open); w.inert = !open;
    t.setAttribute('aria-expanded', open);
    t.innerHTML = open ? 'Hide video <span aria-hidden="true">✕</span>' : '<span aria-hidden="true">▶</span> Watch video';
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
let bhl = LS.g('bhl', {}), bnotes = LS.g('bnotes', {}), bctx = null;   // bctx = { id, c, lang, vs, sel } for the chapter on screen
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
  try { if (shar
