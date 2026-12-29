// The Passwords page: list, editor, health, generator and safety.
import { icon, el, fav, host } from '/icons.js';

const SIDE = [['all', 'key', 'Everything'], ['login', 'globe', 'Passwords'], ['card', 'card', 'Cards'], ['identity', 'user', 'Personal details'], ['note', 'note', 'Notes'], ['trash', 'trash', 'Trash'], null, ['health', 'shield', 'Password health'], ['make', 'bolt', 'Generator'], ['safety', 'lock', 'Safety and backup']];
const NAMES = { login: 'password', card: 'card', identity: 'personal details', note: 'note' };
const FIELDS = {
  login: [['origin', 'Website', 'example.com'], ['user', 'Name or email'], ['pass', 'Password'], ['totp', 'Authenticator key (optional)', 'From the site, when you turn on two-step sign-in']],
  card: [['holder', 'Name on the card'], ['number', 'Card number'], ['month', 'Month', '03'], ['year', 'Year', '2030'], ['cvc', 'Security code']],
  identity: [['first', 'First name'], ['last', 'Last name'], ['email', 'Email'], ['phone', 'Phone'], ['company', 'Company'], ['street', 'Street and number'], ['zip', 'Postal code'], ['city', 'City'], ['country', 'Country']],
  note: [],
};
const HIDDEN = ['pass', 'cvc', 'number', 'totp'], WORDS = ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'];
let view = 'all', query = '', leaked = null, ticker = 0, wish = { length: 20, upper: true, digits: true, symbols: true };

const button = (text, onclick, cls = '') => el('button', { type: 'button', className: `btn ${cls}`, onclick }, text);
const small = (i, label, onclick) => el('button', { type: 'button', className: 'ib', title: label, ariaLabel: label, html: icon(i, 16), onclick });
const meter = () => { const bar = el('i'), word = el('small', { ariaLive: 'polite' }); return { node: el('div', { className: 'force' }, el('div', { className: 'meter' }, bar), word), show: (n) => { bar.style.width = n == null ? '0' : `${(n + 1) * 20}%`; bar.style.background = n == null || n > 2 ? 'var(--good)' : n === 2 ? 'var(--warn)' : 'var(--bad)'; word.textContent = n == null ? '' : WORDS[n]; } }; };
const secret = (label, extra = {}) => el('input', { type: 'password', autocomplete: 'off', placeholder: label, ariaLabel: label, ...extra });

export async function passwordsPage(kit) {
  const { call, toast, frame } = kit, again = () => passwordsPage(kit); clearInterval(ticker);
  const d = await call('passwords'), pack = (...kids) => frame('Passwords', ...kids);

  if (d.foreign) return pack(el('div', { className: 'result' }, 'These passwords were saved by another Windows account and cannot be opened here.'));
  if (d.locked) {
    leaked = null; for (const x of document.querySelectorAll('dialog')) x.close();
    const box = secret('Master password or recovery code'), said = el('p', { className: 'wrong', ariaLive: 'polite' }), go = el('button', { className: 'btn main' }, 'Unlock');
    pack(el('form', { className: 'door', onsubmit: async (e) => { e.preventDefault(); go.disabled = true; said.textContent = ''; if (!await call('vaultUnlock', box.value)) { said.textContent = 'That is not the master password or the recovery code.'; go.disabled = false; box.select(); } } },
      el('span', { className: 'big', html: icon('lock', 34) }), el('h2', {}, 'Your passwords are locked'), box, go, said, el('button', { type: 'button', className: 'plain', onclick: () => call('vaultErase') }, 'I lost both. Erase everything and start again')));
    box.focus(); return;
  }

  const s = d.settings, logins = d.items.filter((i) => i.type === 'login'), bad = (i) => i.weak || i.reused || i.old || leaked?.[i.id];
  const copy = async (id, field, what) => { await call('passwordCopy', { id, field }); toast(`${what} copied. It leaves the clipboard in 30 seconds.`); };
  const body = el('div', {}), side = el('div', { className: 'side' });
  const go = (v) => { view = v; clearInterval(ticker); side.replaceChildren(...SIDE.map((x) => (x ? el('button', { className: x[0] === v ? 'on' : '', html: icon(x[1], 17), onclick: () => go(x[0]) }, x[2], x[0] === 'health' && logins.some(bad) && el('b', { className: 'num' }, logins.filter(bad).length)) : el('hr')))); body.replaceChildren(...[({ health, make, safety, trash }[v] || list)()].flat(2).filter(Boolean)); };

  // ---- the list
  const chips = (i) => [i.weak && 'Weak', i.reused && 'Used twice', i.old && 'Over a year old', leaked?.[i.id] && 'Leaked'].filter(Boolean).map((t) => el('span', { className: `tag${t === 'Leaked' || t === 'Weak' ? ' red' : ''}` }, t));
  const nameOf = (i) => i.title || (i.type === 'login' ? host(i.origin) : i.type === 'card' ? 'Card' : 'Untitled');
  const item = (i, tags) => el('div', { className: 'item' }, i.type === 'login' ? fav({ url: i.origin, title: i.title }) : el('span', { className: 'ic', html: icon(SIDE.find((x) => x?.[0] === i.type)[1], 20) }),
    el('button', { className: 'm', onclick: () => edit(i.type, i.id) }, el('span', {}, nameOf(i)), el('small', {}, i.hint || (i.type === 'login' ? '(no name)' : ''))), tags && chips(i),
    el('span', { className: 'a' }, i.type === 'login' && [small('user', 'Copy name', () => copy(i.id, 'user', 'Name')), small('key', 'Copy password', () => copy(i.id, 'pass', 'Password')), i.code && small('clock', 'Copy 6-digit code', () => copy(i.id, 'code', 'Code')), small('open', 'Open the website', () => call('open', { url: i.origin, newTab: true }))], i.type === 'card' && small('card', 'Copy card number', () => copy(i.id, 'number', 'Card number')),
      small('star', i.fav ? 'Remove from favourites' : 'Add to favourites', async () => { await call('passwordFav', i.id); again(); }), small('trash', 'Move to trash', async () => { await call('passwordRemove', i.id); toast('Moved to the trash for 30 days'); again(); })), i.fav && el('span', { className: 'liked', html: icon('star', 14) }));
  function list() {
    const mine = d.items.filter((i) => view === 'all' || i.type === view).sort((a, b) => b.fav - a.fav || nameOf(a).localeCompare(nameOf(b))), out = el('div', {});
    const draw = () => { const q = query.toLowerCase(), hit = mine.filter((i) => !q || `${nameOf(i)} ${i.hint} ${i.origin || ''}`.toLowerCase().includes(q)); out.replaceChildren(...(hit.length ? hit.map((i) => item(i)) : [el('p', { className: 'empty' }, q ? 'Nothing matches.' : view === 'all' || view === 'login' ? 'VORTAX offers to save a password when you sign in to a site. You can also add one here or bring them from another browser.' : 'Nothing here yet.')])); };
    const add = view === 'all' ? Object.keys(NAMES) : [view]; draw();
    return [el('div', { className: 'chips' }, add.map((t) => el('button', { className: 'btn', onclick: () => edit(t) }, `Add ${NAMES[t]}`)), (view === 'all' || view === 'login') && el('button', { className: 'btn', onclick: () => kit.importPw() }, 'Import from a file')),
      !d.master && d.items.length > 0 && view === 'all' && el('div', { className: 'result tip' }, el('div', {}, el('b', {}, 'Add a master password'), ' so nobody using this PC can open this list.'), button('Set it up', () => go('safety'), 'main')),
      mine.length > 0 && el('input', { type: 'search', placeholder: 'Search', ariaLabel: 'Search passwords', value: query, oninput: (e) => { query = e.target.value; draw(); } }), out];
  }

  function trash() {
    if (!d.trash.length) return el('p', { className: 'empty' }, 'The trash is empty. Deleted items stay here for 30 days.');
    return [el('div', { className: 'chips' }, el('button', { className: 'btn', onclick: async () => { if (await call('trashEmpty')) again(); } }, 'Empty the trash')), d.trash.map((i) => el('div', { className: 'item' }, el('span', { className: 'ic', html: icon(SIDE.find((x) => x?.[0] === i.type)[1], 20) }), el('div', { className: 'm', style: 'cursor:default' }, el('span', {}, nameOf(i)), el('small', {}, `${i.hint ? `${i.hint}, ` : ''}deleted ${new Date(i.gone).toLocaleDateString()}`)), button('Restore', async () => { await call('passwordRestore', i.id); again(); })))];
  }

  // ---- one item
  async function edit(type, id, past) {
    const x = id ? await call('passwordGet', id) : { type }; if (!x) return again();
    const box = {}, force = meter(), rate = async () => force.show(box.pass?.value ? await call('passwordScore', { pass: box.pass.value, hints: [box.user.value, box.origin.value] }) : null), said = el('p', { className: 'wrong', ariaLive: 'polite' });
    const field = ([k, label, hint]) => {
      const hide = HIDDEN.includes(k), i = box[k] = el('input', { type: hide ? 'password' : 'text', autocomplete: 'off', spellcheck: false, value: x[k] || '', placeholder: hint || '', oninput: k === 'pass' ? rate : null });
      const code = k === 'totp' && x.totp && el('button', { type: 'button', className: 'code', title: 'Copy the code', onclick: () => copy(id, 'code', 'Code') });
      if (code) { const tick = async () => { const c = await call('passwordCode', id); if (c && dlg.open) code.textContent = `${c.code.slice(0, 3)} ${c.code.slice(3)}   ${c.left}s`; }; tick(); ticker = setInterval(tick, 1000); }
      return el('label', { className: k === 'month' || k === 'year' ? 'half' : '' }, label, el('span', { className: 'with' }, i, hide && small('eye', `Show ${label.toLowerCase()}`, () => { i.type = i.type === 'password' ? 'text' : 'password'; }), id && x[k] && k !== 'totp' && small('copy', `Copy ${label.toLowerCase()}`, () => copy(id, k, label)), k === 'pass' && small('bolt', 'Make a strong password', async () => { i.value = (await call('passwordMake', wish)).pass; i.type = 'text'; rate(); })), k === 'pass' && force.node, code);
    };
    const title = el('input', { type: 'text', value: x.title || '', placeholder: type === 'login' ? 'Optional' : '' }), note = el('textarea', { value: x.note || '' });
    const was = x.was?.length > 0 && el('details', { open: !!past }, el('summary', {}, `Earlier passwords (${x.was.length})`), x.was.map((o) => { const t = el('code', {}, '••••••••'); return el('div', { className: 'past' }, t, el('small', {}, new Date(o.at).toLocaleDateString()), small('eye', 'Show', () => { t.textContent = t.textContent === o.pass ? '••••••••' : o.pass; })); }));
    const form = el('form', { onsubmit: async (e) => { e.preventDefault(); const r = await call('passwordSave', { id, type, fav: x.fav, title: title.value, note: note.value, ...Object.fromEntries(Object.entries(box).map(([k, i]) => [k, i.value])) }); if (r.error) { said.textContent = r.error; return; } dlg.close(); toast('Saved'); again(); } },
      el('h2', {}, id ? nameOf(x) : `New ${NAMES[type]}`), el('div', { className: 'fields' }, FIELDS[type].map(field), el('label', {}, type === 'login' || type === 'card' ? 'Label' : 'Title', title), el('label', {}, 'Note', note)), was, said, el('div', { className: 'r' }, button('Cancel', () => dlg.close()), el('button', { className: 'btn main' }, 'Save')));
    const dlg = el('dialog', { className: 'wide', onclose: () => { clearInterval(ticker); dlg.remove(); } }, form); document.body.append(dlg); dlg.showModal(); if (type === 'login') rate();
  }

  // ---- health
  function health() {
    const all = logins.length, worst = logins.filter(bad), points = all ? Math.round(100 * (1 - worst.length / all)) : 100;
    const group = (t, note, test) => { const l = logins.filter(test); return el('section', { className: 'box' }, el('h2', {}, t, el('b', { className: 'num' }, l.length)), ...(l.length ? [el('p', {}, note), ...l.map((i) => item(i))] : [el('p', {}, 'None. Good.')])); };
    if (!all) return el('p', { className: 'empty' }, 'Save a few passwords first, and this page shows which ones to change.');
    return [el('div', { className: 'score' }, el('b', { style: `--n:${points * 3.6}deg;--c:var(--${points > 80 ? 'good' : points > 50 ? 'warn' : 'bad'})` }, el('span', {}, `${points}%`)), el('div', {}, el('h2', {}, worst.length ? `${worst.length} of ${all} passwords need a look` : `All ${all} passwords look good`), el('p', {}, 'To fix one, open the website, change the password there, and let VORTAX save the new one.'))),
      el('section', { className: 'box' }, el('h2', {}, 'Leaked passwords'), el('p', {}, 'Compares your passwords with the Have I Been Pwned list of leaked ones. Only 5 characters of a fingerprint of each password are sent, never the password, the name or the site.'),
        button(leaked ? 'Check again' : 'Check for leaks', async (e) => { const b = e.target; b.disabled = true; b.textContent = 'Checking...'; try { const r = await call('passwordLeaks'), n = Object.keys(r.hit).length; if (!r.failed || n) leaked = r.hit; toast(r.failed ? 'Some passwords could not be checked. Try again when you are online.' : n ? `${n} found in leaks` : 'None of your passwords are in the list'); } catch { toast('The check did not work. Try again when you are online.'); } if (view === 'health') again(); }, 'main'),
        leaked && el('div', {}, logins.filter((i) => leaked[i.id]).map((i) => item(i)))),
      group('Weak', 'Easy to guess.', (i) => i.weak), group('Used more than once', 'If one site leaks it, the others open too.', (i) => i.reused), group('Older than a year', 'Not changed for a long time.', (i) => i.old)];
  }

  // ---- generator
  function make() {
    const out = el('output', { className: 'made' }), force = meter(); let now = '';
    const fresh = async () => { const r = await call('passwordMake', wish); now = r.pass; out.textContent = now; force.show(r.score); };
    const flip = (k, t) => el('label', { className: 'row' }, el('div', {}, t), el('input', { type: 'checkbox', role: 'switch', className: 'switch', checked: wish[k], onchange: (e) => { wish[k] = e.target.checked; fresh(); } })), n = el('b', {}, wish.length);
    fresh();
    return [el('section', { className: 'box' }, out, force.node, el('div', { className: 'chips' }, button('Copy', async () => { await call('passwordKeep', now); toast('Copied. It leaves the clipboard in 30 seconds.'); }, 'main'), button('Another one', fresh)),
      el('div', { className: 'rows' }, el('label', { className: 'row' }, el('div', {}, 'Length'), n, el('input', { type: 'range', min: 8, max: 64, value: wish.length, oninput: (e) => { wish.length = +e.target.value; n.textContent = wish.length; fresh(); } })), flip('upper', 'Capital letters'), flip('digits', 'Digits'), flip('symbols', 'Symbols'))),
      d.made.length > 0 && el('section', { className: 'box' }, el('h2', {}, 'Made recently'), el('p', {}, 'In case a sign-up went wrong before the password was saved.'), d.made.map((m) => { const t = el('code', {}, '••••••••••••'); return el('div', { className: 'past' }, t, el('small', {}, [m.site, new Date(m.at).toLocaleString()].filter(Boolean).join('  ')), small('eye', 'Show', () => { t.textContent = t.textContent === m.pass ? '••••••••••••' : m.pass; })); }))];
  }

  // ---- safety
  function askFor(title, text, fields, yes, done) {
    const said = el('p', { className: 'wrong', ariaLive: 'polite' }), ok = el('button', { className: 'btn main' }, yes);
    const dlg = el('dialog', { onclose: () => dlg.remove() }, el('form', { onsubmit: async (e) => { e.preventDefault(); ok.disabled = true; said.textContent = ''; const r = await done().catch(() => ({ error: 'That did not work.' })); ok.disabled = false; if (r?.error) said.textContent = r.error; else dlg.close(); } }, el('h2', {}, title), text && el('p', {}, text), fields, said, el('div', { className: 'r' }, button('Cancel', () => dlg.close()), ok)));
    document.body.append(dlg); dlg.showModal();
  }
  const old = () => secret('Current master password');
  function master() {
    const now = d.master && old(), a = secret('New master password'), b = secret('The same again'), force = meter(); a.oninput = async () => force.show(a.value ? await call('passwordScore', { pass: a.value }) : null);
    askFor(d.master ? 'Change the master password' : 'Set a master password', 'You type it once to open your passwords. VORTAX does not store it, so nobody can look it up for you.', [now, a, force.node, b].filter(Boolean), 'Continue', async () => {
      if (a.value !== b.value) return { error: 'The two are not the same.' };
      const r = await call('vaultProtect', { old: now?.value, next: a.value }); if (r.error) return r;
      const dlg = el('dialog', { oncancel: (e) => e.preventDefault(), onclose: () => { dlg.remove(); again(); } }, el('h2', {}, 'Your recovery code'), el('p', {}, 'Write it on paper and keep it safe. It is the only way in if you forget the master password, and it is shown only now.'), el('output', { className: 'made' }, r.code), el('div', { className: 'r' }, button('Copy', async () => { await call('copyText', r.code); toast('Copied. It leaves the clipboard in 30 seconds.'); }), button('I wrote it down', () => dlg.close(), 'main')));
      document.body.append(dlg); dlg.showModal(); return {};
    });
  }
  function safety() {
    const set = (p) => { Object.assign(s, p); return call('set', p); }, line = (t, n, ...kids) => el('div', { className: 'row' }, el('div', {}, t, n && el('small', {}, n)), ...kids);
    const sw = (k, t, n) => el('label', { className: 'row' }, el('div', {}, t, el('small', {}, n)), el('input', { type: 'checkbox', role: 'switch', className: 'switch', checked: s[k], onchange: (e) => set({ [k]: e.target.checked }) }));
    const box = (t, ...rows) => el('section', { className: 'box' }, el('h2', {}, t), el('div', { className: 'rows' }, rows.flat().filter(Boolean)));
    const never = s.pwNever.map((h) => line(h, 'VORTAX does not offer to save here', button('Offer again', async () => { await set({ pwNever: s.pwNever.filter((x) => x !== h) }); go('safety'); })));
    return [box('Master password',
      d.master ? [line('Master password is on', 'Your passwords are encrypted with it, on top of the Windows encryption.', button('Change', master), button('Turn off', () => { const o = old(); askFor('Turn off the master password?', 'Anyone using your Windows account can then open your passwords.', [o], 'Turn off', () => call('vaultUnprotect', o.value)); }, 'bad')),
        line('Lock by itself', 'Also locks when Windows locks or sleeps.', el('select', { ariaLabel: 'Lock by itself', onchange: (e) => set({ vaultLock: +e.target.value }) }, [[1, 'After 1 minute'], [5, 'After 5 minutes'], [15, 'After 15 minutes'], [60, 'After 1 hour'], [240, 'After 4 hours'], [0, 'When VORTAX closes']].map(([v, t]) => el('option', { value: v, selected: v === s.vaultLock }, t)))),
        line('Lock now', '', button('Lock', () => call('vaultLock')))]
        : line('No master password yet', 'Your passwords are encrypted by Windows, but anyone using your Windows account can open them.', button('Set it up', master, 'main'))),
    box('On websites', sw('pwOffer', 'Offer to save passwords', 'Asks after you sign in to a site.'), sw('pwPanel', 'Show the list under sign-in fields', 'When you click a name, password, card or address field.'), never),
    box('Backup',
      line('Save a locked backup', 'One file with everything in it. It opens in VORTAX on any PC with the password you choose.', button('Save backup', () => { const m = d.master && old(), a = secret('Password for this backup'), b = secret('The same again'); askFor('Save a locked backup', 'Do not lose this password. Without it the backup cannot be opened.', [m, a, b].filter(Boolean), 'Save', async () => { if (a.value !== b.value) return { error: 'The two are not the same.' }; const r = await call('vaultExport', { kind: 'locked', secret: a.value, master: m?.value }); if (r?.ok) toast('Backup saved'); return r; }); })),
      line('Open a backup', 'Adds what is missing here. Nothing is overwritten.', button('Choose', () => { const a = secret('Password of the backup'); askFor('Open a backup', '', [a], 'Choose the file', async () => { const r = await call('vaultRestore', a.value); if (r && !r.error) { toast(`${r.count} items added`); again(); } return r; }); })),
      line('Save as a plain file', 'For moving to another password manager. Passwords only, readable by anyone.', button('Save CSV', () => { const send = (v) => call('vaultExport', { kind: 'csv', master: v }).then((r) => { if (r?.ok) toast('File saved'); return r; }); if (!d.master) return send(); const m = old(); askFor('Save as a plain file', '', [m], 'Continue', () => send(m.value)); })),
      line('Import from a file', 'A CSV file from another browser or password manager.', button('Choose', () => kit.importPw())))];
  }

  pack(el('div', { className: 'set vault' }, side, body)); go(d.go && SIDE.some((x) => x && x[0] === d.go.view) ? d.go.view : view);
  const to = d.go?.id && d.items.find((i) => i.id === d.go.id); if (to) edit(to.type, to.id, d.go.view === 'past'); else if (d.go?.type === 'login') edit('login');
}
