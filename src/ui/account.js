// The Account page: sign in, and what the account keeps.
import { el, icon, when } from '/icons.js';
const WHAT = { settings: ['Settings and mods', 'Look, sounds, search engine, workspaces. Your connection choice stays on each PC.'], bookmarks: ['Bookmarks', 'Also the shortcuts on the new tab page.'], vault: ['Passwords', 'With cards, details and notes.'], history: ['History', 'The last 2000 pages. Never from private windows.'], extensions: ['Extensions', 'Installed again from the web store on a new PC.'] };
const button = (text, onclick, cls = '') => el('button', { type: 'button', className: `btn ${cls}`, onclick }, text);
const field = (label, type = 'password', extra = {}) => el('input', { type, placeholder: label, ariaLabel: label, autocomplete: 'off', spellcheck: false, ...extra });
let mode = 'login', typed = '', codeShown = false;

export async function accountPage(kit) {
  const { call, toast, frame } = kit, again = () => accountPage(kit), a = await call('account');
  if (codeShown) return; const wrong = () => el('p', { className: 'wrong', ariaLive: 'polite' });
  const send = async (said, go, fn) => { go.disabled = true; const was = go.textContent; go.textContent = 'One moment...'; said.textContent = ''; const r = await fn(); go.disabled = false; go.textContent = was; if (r.error) said.textContent = r.error; return !r.error && r; };
  const showCode = (code) => { codeShown = true; const dlg = el('dialog', { oncancel: (e) => e.preventDefault(), onclose: () => { codeShown = false; dlg.remove(); again(); } }, el('h2', {}, 'Your account recovery code'), el('p', {}, 'Write it on paper and keep it safe. If you forget your password, this is the only way back in. Nobody can reset it for you, and it is shown only now.'), el('output', { className: 'made' }, code), el('div', { className: 'r' }, button('Copy', async () => { await call('copyText', code); toast('Copied. It leaves the clipboard in 30 seconds.'); }), button('I wrote it down', () => dlg.close(), 'main'))); document.body.append(dlg); dlg.showModal(); };
  const ask = (title, text, fields, yes, fn) => { const said = wrong(), go = el('button', { className: 'btn main' }, yes), dlg = el('dialog', { onclose: () => dlg.remove() }, el('form', { onsubmit: async (e) => { e.preventDefault(); const r = await send(said, go, fn); if (r) { dlg.close(); if (r.code) showCode(r.code); else again(); } } }, el('h2', {}, title), el('p', {}, text), fields, said, el('div', { className: 'r' }, button('Cancel', () => dlg.close()), go))); document.body.append(dlg); dlg.showModal(); };

  if (!a.offered) return frame('Account', el('p', { className: 'empty' }, 'Accounts are not available in this version yet.'));
  if (!a.name) {
    const name = field('Username or email', 'text', { value: typed, oninput: (e) => { typed = e.target.value; } }), pass = field(mode === 'login' ? 'Password' : 'New password'), twice = field('The same again'), code = field('Recovery code', 'text'), said = wrong(), go = el('button', { className: 'btn main' }, { login: 'Sign in', join: 'Create account', lost: 'Set new password' }[mode]);
    const tab = (m, t) => el('button', { type: 'button', className: mode === m ? 'on' : '', onclick: () => { mode = m; again(); } }, t);
    if (a.error) said.textContent = a.error;
    const main = frame('Account', el('div', { className: 'join' }, el('img', { src: '/logo.png', alt: '', width: 74, height: 74 }), el('h2', {}, { login: 'Welcome back', join: 'Create your account', lost: 'Get back in' }[mode]), el('p', {}, mode === 'lost' ? 'Type the recovery code you wrote down and choose a new password.' : mode === 'join' ? 'One account for all your PCs. Sign in on any of them and your passwords, bookmarks, history, settings and extensions are there.' : 'Sign in on any PC and everything in your account comes to it.'),
      el('div', { className: 'seg' }, tab('login', 'Sign in'), tab('join', 'Create account')),
      el('form', { onsubmit: async (e) => {
        e.preventDefault(); if (mode !== 'login' && pass.value !== twice.value) { said.textContent = 'The two passwords are not the same.'; return; }
        if (mode !== 'login') codeShown = true; // keeps this page as it is until the code is shown
        const r = await send(said, go, () => call({ login: 'accountLogin', join: 'accountJoin', lost: 'accountRecover' }[mode], { name: name.value, pass: pass.value, code: code.value })); codeShown = false;
        if (r?.code) showCode(r.code); else if (r) { toast('Signed in'); again(); }
      } }, name, mode === 'lost' && code, pass, mode !== 'login' && twice, go, said, mode === 'login' && el('button', { type: 'button', className: 'plain', onclick: () => { mode = 'lost'; again(); } }, 'I forgot my password')),
      el('p', { className: 'lockline' }, el('span', { html: icon('lock', 15) }), 'Saved online, not just on this PC. Only you can open it.')));
    main.parentNode.classList.add('hall'); main.parentNode.prepend(el('div', { className: 'swirl', ariaHidden: 'true' }, el('i'), el('i'), el('i'))); return main;
  }

  const line = (t, n, ...kids) => el('div', { className: 'row' }, el('div', {}, t, n && el('small', {}, n)), ...kids), box = (t, ...rows) => el('section', { className: 'box' }, el('h2', {}, t), el('div', { className: 'rows' }, rows.flat().filter(Boolean)));
  const pcs = el('div', {}); call('accountPcs').then((r) => pcs.replaceChildren(...(r.pcs || []).map((p) => line(p.pc || 'A PC', p.this ? 'This PC' : `Last seen ${new Date(p.seen * 1000).toLocaleString()}`, !p.this && button('Sign out', async () => { const x = await call('accountDrop', { id: p.id }); if (x.error) toast(x.error); again(); })))));
  frame('Account',
    a.need === 'vault' && !a.locked && el('div', { className: 'result tip' }, el('div', {}, el('b', {}, 'Your saved passwords have a master password.'), ' Type it once to bring them to this PC.'), button('Type it', () => { const s = field('Master password or recovery code'); ask('Bring your passwords here', 'The master password you set for your passwords, not the one of this account.', [s], 'Open', () => call('accountVault', { secret: s.value })); }, 'main')),
    a.locked && el('div', { className: 'result' }, 'Your passwords are locked on this PC. They are saved to the account again after you unlock them.'),
    box(a.name, line('Sync', a.busy ? 'Saving...' : a.error || when(a.last), button('Sync now', () => call('accountSync'), 'main'))),
    box('What to keep in the account', Object.entries(WHAT).map(([k, [t, n]]) => el('label', { className: 'row' }, el('div', {}, t, el('small', {}, n)), el('input', { type: 'checkbox', role: 'switch', className: 'switch', checked: a.what[k], onchange: (e) => call('accountWhat', { [k]: e.target.checked }) })))),
    box('Signed-in PCs', pcs),
    box('Security', line('Password', 'Signs out your other PCs and gives you a new recovery code.', button('Change', () => { const o = field('Current password'), n = field('New password'), t = field('The same again'); ask('Change the account password', 'You need the new one on your other PCs.', [o, n, t], 'Change', async () => (n.value === t.value ? call('accountPassword', { old: o.value, pass: n.value }) : { error: 'The two are not the same.' })); })),
      line('Sign out on this PC', 'Everything stays on this PC and in the account.', button('Sign out', async () => { await call('accountLeave'); again(); })),
      line('Delete the account', 'Removes the account and everything it keeps. What is on this PC stays.', button('Delete', () => { const p = field('Password'); ask('Delete your account?', 'The saved copy is erased from the server. This cannot be undone.', [p], 'Delete', () => call('accountDelete', { pass: p.value })); }, 'bad'))));
}
