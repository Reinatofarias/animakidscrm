// Vídeos do site: tocam mudos quando aparecem na tela e pausam quando saem (economiza dados no celular).
(() => {
  const videos = document.querySelectorAll('video[data-auto]');
  if (!videos.length) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) {
    videos.forEach(video => { video.controls = true; });
    return;
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const video = entry.target;
      if (entry.isIntersecting) video.play().catch(() => { video.controls = true; });
      else video.pause();
    }
  }, { rootMargin: '120px 0px', threshold: 0.25 });
  videos.forEach(video => observer.observe(video));
})();

// Cadastro: "Adicionar outra criança" e "Remover" na hora, sem recarregar a página.
// Sem JavaScript, os mesmos botões enviam o formulário e o servidor devolve a tela com a linha a mais ou a menos.
(() => {
  const box = document.querySelector('[data-children]');
  if (!box) return;
  const max = Number(box.dataset.max) || 10;
  const add = box.querySelector('[data-child-add]');
  const count = box.querySelector('[data-children-count]');
  const rows = () => [...box.querySelectorAll('[data-child-row]')];
  const renumber = () => {
    const list = rows();
    list.forEach((row, index) => {
      row.querySelector('[data-child-number]').textContent = String(index + 1);
      row.querySelectorAll('input').forEach(input => { input.name = input.name.replace(/_\d+$/, '_' + index); });
      const remove = row.querySelector('[data-child-remove]');
      remove.value = String(index);
      remove.hidden = list.length === 1;
    });
    add.hidden = list.length >= max;
    count.value = String(list.length);
  };
  box.addEventListener('click', event => {
    const remove = event.target.closest('[data-child-remove]');
    if (remove) {
      event.preventDefault();
      remove.closest('[data-child-row]').remove();
      renumber();
      rows().at(-1)?.querySelector('input')?.focus();
      return;
    }
    if (event.target.closest('[data-child-add]')) {
      event.preventDefault();
      const list = rows();
      if (list.length >= max) return;
      const copy = list.at(-1).cloneNode(true);
      copy.querySelectorAll('input').forEach(input => { input.value = ''; input.removeAttribute('aria-invalid'); });
      copy.querySelectorAll('.field-error').forEach(el => el.remove());
      list.at(-1).after(copy);
      renumber();
      copy.querySelector('input').focus();
    }
  });
})();

// Pix copia e cola na proposta.
document.addEventListener('click', async event => {
  const button = event.target.closest('[data-copy]');
  if (!button) return;
  const source = button.closest('section, div')?.querySelector('[data-copy-source]');
  if (!source) return;
  try { await navigator.clipboard.writeText(source.value); } catch { source.select(); document.execCommand('copy'); }
  const old = button.innerHTML; button.textContent = 'Código copiado!'; setTimeout(() => { button.innerHTML = old; }, 1800);
});

// Formulário do site: avisa na hora se a data escolhida já tem festa confirmada.
(() => {
  const input = document.querySelector('input[name=date][type=date]');
  if (!input) return;
  const note = document.createElement('p');
  note.className = 'date-status';
  note.setAttribute('role', 'status');
  input.insertAdjacentElement('afterend', note);
  let busy = null;
  const check = async () => {
    if (!input.value) { note.textContent = ''; note.className = 'date-status'; return; }
    busy ??= await fetch('/disponibilidade.json').then(r => r.json()).then(data => new Set(data.busy)).catch(() => new Set());
    const taken = busy.has(input.value);
    note.textContent = taken ? 'Essa data já tem uma festa confirmada. Escolha outra ou envie assim mesmo que a equipe procura uma solução.' : 'Data livre na agenda da carretinha!';
    note.className = 'date-status ' + (taken ? 'is-busy' : 'is-free');
  };
  input.addEventListener('change', check);
  if (input.value) check();
})();
