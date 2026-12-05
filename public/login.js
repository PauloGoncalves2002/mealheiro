(async function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const post = async (url, body) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'mealheiro' }, body: JSON.stringify(body), credentials: 'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    return j;
  };
  let setup = false;
  try {
    const st = await (await fetch('api/auth/status', { credentials: 'same-origin' })).json();
    if (st.loggedIn) { location.href = './'; return; }
    setup = !!st.needsSetup;
    if (st.version) { const v = document.createElement('div'); v.id = 'ver'; v.textContent = 'v' + st.version; document.body.appendChild(v); }
  } catch (e) { $('#sub').textContent = 'Não consegui contactar o servidor.'; return; }
  if (setup) {
    $('#sub').textContent = 'Primeira utilização: cria a conta de administrador.';
    $('#p').autocomplete = 'new-password'; $('#p').placeholder = 'Palavra-passe (mín. 8 caracteres)';
    $('#p2').classList.remove('hide'); $('#go').textContent = 'Criar conta e entrar';
  } else $('#sub').textContent = 'Entra para ver as tuas finanças.';
  $('#f').classList.remove('hide');
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault(); $('#err').textContent = ''; $('#go').disabled = true;
    try {
      const username = $('#u').value.trim(), password = $('#p').value;
      if (setup) {
        if (password !== $('#p2').value) throw new Error('As palavras-passe não coincidem.');
        await post('api/auth/setup', { username, password });
      } else await post('api/auth/login', { username, password });
      location.href = './';
    } catch (err) { $('#err').textContent = err.message; $('#go').disabled = false; }
  });
})();
