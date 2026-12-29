// Arrastar cards entre colunas do funil (computador). Sem este script, a etapa muda pela ficha.
(() => {
  const board = document.querySelector('.board');
  if (!board || !('draggable' in document.createElement('a'))) return;
  const status = document.querySelector('.drag-status');
  let dragged = null;
  board.addEventListener('dragstart', event => {
    const card = event.target.closest('.lead-card');
    if (!card) return;
    dragged = card;
    card.classList.add('dragging');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', card.dataset.id);
  });
  board.addEventListener('dragend', () => {
    dragged?.classList.remove('dragging');
    board.querySelectorAll('.drop').forEach(lane => lane.classList.remove('drop'));
  });
  board.addEventListener('dragover', event => {
    const lane = event.target.closest('.lane');
    if (!lane || !dragged) return;
    event.preventDefault();
    board.querySelectorAll('.drop').forEach(item => item !== lane && item.classList.remove('drop'));
    lane.classList.add('drop');
  });
  board.addEventListener('drop', async event => {
    const lane = event.target.closest('.lane');
    if (!lane || !dragged) return;
    event.preventDefault();
    const card = dragged;
    if (card.closest('.lane') === lane) return;
    lane.appendChild(card);
    if (status) status.textContent = 'Salvando…';
    const body = new URLSearchParams({ stage: lane.dataset.stage, version: card.dataset.version });
    try {
      const response = await fetch(`/crm/oportunidades/${card.dataset.id}/mover`, { method: 'POST', body, credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      const result = await response.json();
      if (result.redirect) return void (location.href = result.redirect);
      if (!response.ok) throw new Error(result.error || 'Não foi possível mover.');
      location.reload();
    } catch (error) {
      if (status) status.textContent = error.message + ' Recarregando…';
      setTimeout(() => location.reload(), 1500);
    }
  });
})();

// Registra o service worker (necessário para os avisos no celular).
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});

// Botão "Instalar o aplicativo" (Android e computador com Chrome/Edge).
(() => {
  const button = document.getElementById('instalar');
  const done = document.querySelector('.install-done');
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone && done) done.hidden = false;
  if (!button) return;
  let promptEvent = null;
  addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent = event;
    button.hidden = false;
  });
  button.addEventListener('click', async () => {
    if (!promptEvent) return;
    promptEvent.prompt();
    await promptEvent.userChoice.catch(() => null);
    promptEvent = null;
    button.hidden = true;
  });
  addEventListener('appinstalled', () => {
    button.hidden = true;
    if (done) done.hidden = false;
  });
})();

// Ligar e desligar os avisos neste aparelho.
(() => {
  const card = document.querySelector('.push-card');
  const on = document.getElementById('avisos');
  const off = document.getElementById('avisos-off');
  const status = card?.querySelector('.push-status');
  const key = card?.dataset.key;
  if (!card || !on || !key) return;
  const say = text => { if (status) status.textContent = text; };
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    say(/iphone|ipad/i.test(navigator.userAgent)
      ? 'No iPhone, instale o CRM na Tela de Início (passo a passo ao lado) e ligue os avisos pelo ícone instalado.'
      : 'Este navegador não recebe avisos. No Android, use o Chrome.');
    return;
  }
  const toBytes = base64 => {
    const text = atob((base64 + '='.repeat((4 - base64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(text, char => char.charCodeAt(0));
  };
  const send = (path, values) => fetch(path, {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(values)
  });
  const refresh = async () => {
    const registration = await navigator.serviceWorker.ready;
    const current = await registration.pushManager.getSubscription();
    on.hidden = Boolean(current);
    if (off) off.hidden = !current;
    if (current) say('Avisos ligados neste aparelho.');
    else if (Notification.permission === 'denied') say('Os avisos foram bloqueados neste aparelho. Libere em Configurações › Apps › Notificações e recarregue a página.');
    return current;
  };
  on.addEventListener('click', async () => {
    on.disabled = true;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Permissão negada. Toque em Permitir quando o celular perguntar.');
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
      const data = subscription.toJSON();
      const response = await send('/crm/celular/avisos', { endpoint: data.endpoint, p256dh: data.keys.p256dh, auth: data.keys.auth });
      if (!response.ok) throw new Error('Não foi possível salvar este aparelho.');
      location.href = '/crm/celular?ligado=1';
    } catch (error) {
      say(error.message);
      on.disabled = false;
    }
  });
  off?.addEventListener('click', async () => {
    const registration = await navigator.serviceWorker.ready;
    const current = await registration.pushManager.getSubscription();
    if (current) {
      await send('/crm/celular/avisos', { endpoint: current.endpoint, remove: '1' }).catch(() => null);
      await current.unsubscribe();
    }
    location.href = '/crm/celular';
  });
  refresh().catch(() => {});
})();

// Lançamento financeiro: ao trocar Recebimento/Despesa, a categoria acompanha.
document.querySelectorAll('.entry-form').forEach(form => {
  const select = form.querySelector('select[name="category"]');
  form.querySelectorAll('input[name="kind"]').forEach(radio => radio.addEventListener('change', () => {
    const group = select?.querySelector(`optgroup[label="${radio.value === 'in' ? 'Recebimento' : 'Despesa'}"]`);
    if (group && !group.contains(select.selectedOptions[0])) select.value = group.querySelector('option').value;
  }));
});

// Ficha: mostra "motivo da perda" só em Perdido e "data livre" só em Confirmado.
document.querySelectorAll('[data-stage-select]').forEach(select => {
  const form = select.closest('form');
  const sync = () => {
    form.querySelectorAll('.when-lost').forEach(el => el.classList.toggle('is-hidden', select.value !== 'lost'));
    form.querySelectorAll('.when-confirmed').forEach(el => el.classList.toggle('is-hidden', select.value !== 'confirmed'));
  };
  select.addEventListener('change', sync);
  sync();
});

// Editor de páginas: mostra os campos do tipo escolhido (orçamento ou cadastro promocional).
document.querySelectorAll('[data-kind-select]').forEach(radio => {
  const form = radio.closest('form');
  const sync = () => {
    const kind = form.querySelector('[data-kind-select]:checked')?.value || 'quote';
    form.querySelectorAll('.when-quote').forEach(el => el.classList.toggle('is-hidden', kind !== 'quote'));
    form.querySelectorAll('.when-signup').forEach(el => el.classList.toggle('is-hidden', kind !== 'signup'));
  };
  // Textos e opções que ainda estão no padrão do tipo anterior passam para o padrão do novo tipo.
  form.dataset.kind ||= form.querySelector('[data-kind-select]:checked')?.value || 'quote';
  radio.addEventListener('change', () => {
    const previous = form.dataset.kind;
    const kind = form.querySelector('[data-kind-select]:checked')?.value || 'quote';
    form.querySelectorAll('[data-quote][data-signup]').forEach(input => {
      if (input.type === 'checkbox') { if (input.checked === (input.dataset[previous] === '1')) input.checked = input.dataset[kind] === '1'; }
      else if (input.value.trim() === input.dataset[previous]) input.value = input.dataset[kind];
    });
    form.dataset.kind = kind;
  });
  radio.addEventListener('change', sync);
});

// Janelas (pop-up): links com data-modal abrem o <dialog> da própria tela. Sem JavaScript, o link leva ao formulário.
(() => {
  const openDialog = (dialog, trigger) => {
    if (!dialog || typeof dialog.showModal !== 'function') return false;
    if (trigger?.dataset.date) {
      const field = dialog.querySelector('input[name=event_date]');
      if (field) field.value = trigger.dataset.date;
    }
    dialog.showModal();
    dialog.querySelector('[aria-invalid=true], input:not([type=hidden]):not([type=radio]), select, textarea')?.focus();
    return true;
  };
  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-modal]');
    if (trigger && openDialog(document.getElementById(trigger.dataset.modal), trigger)) return void event.preventDefault();
    const close = event.target.closest('[data-close]');
    if (close && close.closest('dialog[open]')) { event.preventDefault(); close.closest('dialog').close(); }
  });
  document.querySelectorAll('dialog.modal').forEach(dialog => {
    // Clique fora da caixa fecha a janela.
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    if (dialog.hasAttribute('data-open')) openDialog(dialog);
  });
  const fromHash = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  if (fromHash?.matches('dialog.modal')) {
    openDialog(fromHash);
    history.replaceState(null, '', location.pathname + location.search);
  }
})();

// Filtros que se aplicam assim que a opção muda.
document.querySelectorAll('[data-autosubmit]').forEach(field => field.addEventListener('change', () => field.form.requestSubmit()));

// Popovers de filtro: fecham ao clicar fora.
document.addEventListener('click', event => {
  document.querySelectorAll('details.more-filters[open]').forEach(item => { if (!item.contains(event.target)) item.open = false; });
});

// Lançamento: a categoria acompanha o tipo (recebimento ou despesa).
document.querySelectorAll('[data-entry-form]').forEach(form => {
  const select = form.querySelector('select[name=category]');
  const sync = () => {
    const kind = form.querySelector('input[name=kind]:checked')?.value || 'in';
    select.querySelectorAll('optgroup').forEach(group => { group.disabled = group.dataset.kind !== kind; group.hidden = group.dataset.kind !== kind; });
    if (select.selectedOptions[0]?.parentElement.disabled) select.value = select.querySelector(`optgroup[data-kind=${kind}] option`).value;
  };
  form.querySelectorAll('input[name=kind]').forEach(radio => radio.addEventListener('change', sync));
  sync();
});

// Editor de página: avisa quando há alterações sem salvar.
document.querySelectorAll('[data-dirty-watch]').forEach(form => {
  const state = form.querySelector('[data-save-state]');
  let dirty = false;
  const mark = () => {
    if (dirty) return;
    dirty = true;
    form.classList.add('is-dirty');
    if (state) state.textContent = 'Alterações não salvas';
  };
  form.addEventListener('input', mark);
  form.addEventListener('change', mark);
  form.addEventListener('submit', () => { dirty = false; if (state) state.textContent = 'Salvando…'; });
  addEventListener('beforeunload', event => { if (dirty) event.preventDefault(); });
});

// Modelo de proposta: prévia ao vivo enquanto digita.
document.querySelectorAll('[data-proposal-form]').forEach(form => {
  const update = () => {
    form.querySelectorAll('[data-preview]').forEach(field => {
      const key = field.dataset.preview;
      const list = document.querySelector(`[data-preview-list=${key}]`);
      if (list) list.replaceChildren(...field.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => Object.assign(document.createElement('li'), { textContent: line })));
      const text = document.querySelector(`[data-preview-text=${key}]`);
      if (text) text.textContent = field.value.trim() || '—';
    });
  };
  form.addEventListener('input', update);
});

// Prévia do editor de página: o texto clicado vira editável e vai direto para o campo do formulário (e vice-versa).
document.querySelectorAll('[data-live-preview]').forEach(preview => {
  const form = document.getElementById('editor');
  if (!form) return;
  preview.querySelectorAll('[data-bind]').forEach(node => {
    const field = form.elements[node.dataset.bind];
    if (!field) return;
    try { node.contentEditable = 'plaintext-only'; } catch { node.contentEditable = 'true'; }
    if (node.contentEditable !== 'plaintext-only') node.contentEditable = 'true';
    node.setAttribute('role', 'textbox');
    node.setAttribute('aria-label', field.closest('label')?.firstChild?.textContent?.trim() || node.dataset.empty);
    node.addEventListener('input', () => {
      field.value = node.textContent.replace(/\s+/g, ' ').trimStart().slice(0, Number(field.maxLength) > 0 ? field.maxLength : 500);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    node.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); node.blur(); } });
    node.addEventListener('paste', event => { event.preventDefault(); document.execCommand('insertText', false, (event.clipboardData?.getData('text/plain') || '').replace(/\s+/g, ' ')); });
    node.addEventListener('blur', () => { node.textContent = field.value.trim(); });
    field.addEventListener('input', () => { if (document.activeElement !== node) node.textContent = field.value; });
  });
  form.querySelectorAll('input[name=theme]').forEach(radio => radio.addEventListener('change', () => {
    preview.className = preview.className.replace(/theme-\w+/, 'theme-' + radio.value);
  }));
});

// Lixeira nas listas: abre a janela de confirmação já apontando para o item.
document.addEventListener('click', event => {
  const trigger = event.target.closest('[data-delete]');
  const dialog = document.getElementById('confirmar-exclusao');
  if (!trigger || !dialog?.showModal) return;
  event.preventDefault();
  const form = dialog.querySelector('[data-delete-form]');
  form.action = trigger.dataset.delete;
  form.reset();
  dialog.querySelector('[data-delete-target]').textContent = trigger.dataset.deleteName || 'este item';
  const id = trigger.dataset.deleteId || '';
  form.querySelector('[data-delete-id]').value = id;
  form.querySelector('[data-delete-id]').disabled = !id;
  form.querySelector('[data-delete-action]').disabled = !id;
  dialog.showModal();
});

// Botões "Copiar": copiam o texto do campo marcado com data-copy-source mais próximo.
document.addEventListener('click', async event => {
  const button = event.target.closest('[data-copy]');
  if (!button) return;
  const source = button.parentElement.querySelector('[data-copy-source]') || button.closest('section, div')?.querySelector('[data-copy-source]');
  if (!source) return;
  try { await navigator.clipboard.writeText(source.value); } catch { source.select(); document.execCommand('copy'); }
  const old = button.textContent; button.textContent = 'Copiado!'; setTimeout(() => { button.textContent = old; }, 1600);
});

// Ficha do dia: botão Imprimir.
document.querySelectorAll('[data-print]').forEach(button => button.addEventListener('click', () => window.print()));

// Filas de um toque (aniversários em lote, pós-festa): ao enviar, o WhatsApp abre em outra aba e o item sai da lista.
document.querySelectorAll('[data-queue-send]').forEach(formEl => formEl.addEventListener('submit', () => {
  const item = formEl.closest('[data-queue-item]');
  setTimeout(() => {
    if (item) item.classList.add('is-sent');
    const counter = document.querySelector('[data-queue-count]');
    if (counter) counter.textContent = String(Math.max(0, Number(counter.textContent) - 1));
  }, 300);
}));

// Galeria do site: reduz a foto no próprio aparelho (até 1600 px, JPEG) antes de enviar.
document.querySelectorAll('[data-photo-upload]').forEach(formEl => {
  const input = formEl.querySelector('[data-photo-file]');
  const data = formEl.querySelector('[data-photo-data]');
  const status = formEl.querySelector('[data-photo-status]');
  let ready = false;
  input.addEventListener('change', async () => {
    ready = false; data.value = '';
    const file = input.files && input.files[0];
    if (!file) return;
    status.textContent = 'Preparando a foto…';
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, Number(formEl.dataset.max || 1600) / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      data.value = formEl.dataset.type === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.82);
      ready = true;
      status.textContent = `Foto pronta (${canvas.width} × ${canvas.height}, ${Math.round(data.value.length * 0.75 / 1024)} KB).`;
    } catch {
      status.textContent = 'Não foi possível abrir esta foto. Tente outra em JPG ou PNG.';
    }
  });
  formEl.addEventListener('submit', event => {
    if (!ready) { event.preventDefault(); status.textContent = 'Escolha uma foto e espere ficar pronta.'; return; }
    input.disabled = true; // o arquivo original não vai junto, só a versão reduzida
  });
});

// Brincômetro: contagem regressiva por criança. Quando o tempo acaba, o cartão fica vermelho, o celular vibra e apita.
(() => {
  const list = document.querySelector('[data-play-list]');
  if (!list) return;
  const offset = Number(list.dataset.now) - Date.now();
  let audio = null;
  const beep = () => {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.35, 0.7].forEach(at => {
        const osc = audio.createOscillator(); const gain = audio.createGain();
        osc.frequency.value = 880; gain.gain.value = 0.2;
        osc.connect(gain); gain.connect(audio.destination);
        osc.start(audio.currentTime + at); osc.stop(audio.currentTime + at + 0.2);
      });
    } catch { /* sem som neste aparelho */ }
  };
  document.querySelector('[data-play-sound]')?.addEventListener('click', beep);
  const title = document.title;
  const pad = n => String(n).padStart(2, '0');
  const clock = seconds => { const abs = Math.abs(seconds); const hours = Math.floor(abs / 3600); return (seconds < 0 ? '+' : '') + (hours ? hours + ':' : '') + pad(Math.floor(abs / 60) % (hours ? 60 : 1000)) + ':' + pad(abs % 60); };
  const span = seconds => { const s = Math.max(0, seconds); return Math.floor(s / 60) + 'm ' + pad(s % 60) + 's'; };
  const brl = cents => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  // Só passa para o próximo minuto a partir de 35 segundos. A cobrança é feita no servidor com a mesma conta (src/brincometro.ts).
  const billedMinutes = seconds => Math.floor((Math.max(0, seconds) + 25) / 60);
  const set = (card, selector, text) => { const el = card.querySelector(selector); if (el) el.textContent = text; };
  const tick = () => {
    const now = Date.now() + offset;
    let over = 0;
    list.querySelectorAll('[data-play-timer]').forEach(card => {
      // Pausado: mostra o tempo congelado, sem apitar. Correndo: calcula pelo horário de término (ou de início, no Em aberto).
      const paused = card.dataset.paused !== undefined;
      const rate = Number(card.dataset.rate); // centavos por minuto
      const elapsed = paused ? Number(card.dataset.elapsed) : Math.max(0, Math.floor((now - Number(card.dataset.from)) / 1000));
      if (card.dataset.open !== undefined) {
        card.querySelector('[data-play-left]').textContent = clock(elapsed);
        set(card, '[data-play-used]', span(elapsed));
        if (rate) { const value = brl(Math.round(Math.max(1, billedMinutes(elapsed)) * rate)); set(card, '[data-play-money]', value); set(card, '[data-play-value]', value); }
        return;
      }
      const left = paused ? Number(card.dataset.paused) : Math.ceil((Number(card.dataset.ends) - now) / 1000);
      card.querySelector('[data-play-left]').textContent = clock(left);
      set(card, '[data-play-used]', span(elapsed));
      set(card, '[data-play-rest]', left > 0 ? span(left) : 'acabou');
      if (rate) { const value = brl(Math.round(Math.min(billedMinutes(elapsed), Number(card.dataset.minutes)) * rate)); set(card, '[data-play-money]', value + ' usado'); set(card, '[data-play-value]', value); set(card, '[data-play-billed]', String(billedMinutes(elapsed))); }
      // Saiu antes do tempo: a escolha do valor aparece (e é obrigatória) só enquanto falta tempo.
      const early = card.querySelector('[data-play-early]');
      if (early) early.hidden = early.disabled = billedMinutes(elapsed) >= Number(card.dataset.minutes);
      card.classList.toggle('is-ending', !paused && left > 0 && left <= 120);
      if (paused) return;
      if (left <= 0) {
        over++;
        card.classList.add('is-over');
        if (!card.dataset.alerted) {
          card.dataset.alerted = '1';
          beep();
          if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]);
        }
      }
    });
    document.title = over ? `⏰ ${over} acabou · ${title}` : title;
  };
  tick();
  setInterval(tick, 1000);
  // Menu ⋮: Editar dados e Finalizar abrem a parte certa do cartão.
  list.addEventListener('click', event => {
    const item = event.target.closest('[data-play-menu]');
    if (!item) return;
    const card = item.closest('[data-play-timer]');
    const target = card.querySelector(item.dataset.playMenu === 'edit' ? '[data-play-edit]' : '[data-play-finish]');
    item.closest('details').open = false;
    if (target) { target.open = true; target.scrollIntoView({ block: 'nearest' }); target.querySelector('input:not([type=checkbox]), button')?.focus(); }
  });
  // Fecha o menu ⋮ ao tocar fora dele.
  document.addEventListener('click', event => {
    list.querySelectorAll('.play-menu[open]').forEach(menu => { if (!menu.contains(event.target)) menu.open = false; });
  });
  // Cancelar (ou tocar no fundo escuro) fecha a janela de Finalizar ou de Editar dados.
  list.addEventListener('click', event => {
    const close = event.target.closest('[data-play-close]');
    const sheet = event.target.closest('[data-play-finish], [data-play-edit]');
    if (close) { close.closest('details').open = false; return; }
    if (sheet && sheet.open && !event.target.closest('.play-sheet, summary')) sheet.open = false;
  });
  // Tocar no nome da criança abre a edição dos dados do cartão.
  list.addEventListener('click', event => {
    const main = event.target.closest('[data-play-open]');
    if (!main) return;
    const edit = main.closest('[data-play-timer]').querySelector('[data-play-edit]');
    if (edit) { edit.open = !edit.open; if (edit.open) edit.querySelector('input')?.focus(); }
  });
  // Atualiza a lista a cada minuto (outros celulares da equipe), menos quando alguém está digitando ou editando dados.
  setInterval(() => {
    const active = document.activeElement;
    if (active && ['INPUT', 'SELECT', 'TEXTAREA'].includes(active.tagName)) return;
    if (list.querySelector('[data-play-edit][open], [data-play-finish][open], .play-menu[open]')) return;
    location.reload();
  }, 60000);
})();

// Brincômetro, Finalizados: janela de Corrigir, com o valor proporcional acompanhando o tempo digitado.
document.querySelectorAll('[data-play-fix]').forEach(sheet => {
  const form = sheet.querySelector('form');
  const cents = () => Math.round(Math.min(Math.max(0, Number(form.elements.minutes.value) || 0), Number(form.dataset.fixLimit)) * Number(form.dataset.fixRate));
  const shown = form.querySelector('[data-fix-value]');
  form.elements.minutes.addEventListener('input', () => { if (shown) shown.textContent = (cents() / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); });
  form.querySelector('[data-fix-use]')?.addEventListener('click', () => { form.elements.price.value = (cents() / 100).toFixed(2).replace('.', ','); });
  // Cancelar ou tocar no fundo escuro fecha sem salvar.
  sheet.addEventListener('click', event => {
    if (event.target.closest('[data-play-close]')) { form.reset(); sheet.open = false; }
    else if (sheet.open && !event.target.closest('.play-sheet, summary')) sheet.open = false;
  });
});

// Empresa e marca: a prévia e o sistema mudam de cor enquanto a cor é escolhida.
document.querySelectorAll('[data-brand-color]').forEach(input => input.addEventListener('input', () => {
  document.body.style.setProperty(input.dataset.brandColor, input.value);
  const code = input.parentElement.querySelector('code');
  if (code) code.textContent = input.value.toUpperCase();
}));

// Busca: tecla "/" leva para o campo de busca (fora de campos de texto).
document.addEventListener('keydown', event => {
  if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
  const active = document.activeElement;
  if (active && (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable)) return;
  const field = document.querySelector('[data-global-search]');
  if (field && field.offsetParent !== null) { event.preventDefault(); field.focus(); }
});

// Menus suspensos (Novo, conta): fecha ao tocar fora ou com Esc.
document.addEventListener('click', event => {
  document.querySelectorAll('details.quick-create[open], details.user-menu[open]').forEach(menu => { if (!menu.contains(event.target)) menu.removeAttribute('open'); });
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') document.querySelectorAll('details.quick-create[open], details.user-menu[open]').forEach(menu => menu.removeAttribute('open'));
});

// Android: as conversas do CRM abrem direto no WhatsApp Business (o número da empresa), e não no pessoal.
// Sem o Business instalado, abre o link comum. Os envios por formulário seguem a mesma regra em src/app.ts (teamWhatsapp).
if (/Android/i.test(navigator.userAgent)) document.querySelectorAll('a[href^="https://wa.me/"]').forEach(link => {
  const url = new URL(link.href);
  const text = url.searchParams.get('text');
  link.href = `intent://send?phone=${url.pathname.slice(1)}${text ? '&text=' + encodeURIComponent(text) : ''}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=${encodeURIComponent(url.href)};end`;
  link.removeAttribute('target');
});
