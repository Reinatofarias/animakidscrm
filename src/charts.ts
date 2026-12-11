// Gráficos em SVG desenhados no servidor (sem JavaScript e dentro da CSP: só atributos e classes).
const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const monthNames = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "2026-12" -> "dez/26" */
export const monthShort = (month: string) => {
  const [year, number] = month.split('-');
  return `${monthNames[Number(number) - 1] ?? number}/${year.slice(2)}`;
};

/** Teto "redondo" do eixo: 1, 2, 2.5, 5 ou 10 vezes uma potência de 10. */
export function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) if (step * power >= value) return step * power;
  return 10 * power;
}

export type Series = { name: string; key: string };
export type Group = { label: string; values: number[] };

/** Barra com as pontas de cima arredondadas (4px) e a base reta, apoiada no eixo. */
const column = (x: number, y: number, width: number, base: number) => {
  const height = base - y;
  if (height <= 0) return '';
  const r = Math.min(4, width / 2, height);
  return `M${x} ${base}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + width - r}Q${x + width} ${y} ${x + width} ${y + r}V${base}Z`;
};

/**
 * Colunas agrupadas (uma cor por série, mesma ordem sempre).
 * `format` escreve o valor no balão e no eixo; `axis` permite um formato curto no eixo.
 */
export function columnChart(title: string, groups: Group[], series: Series[], format: (value: number) => string, options: { axis?: (value: number) => string; labels?: boolean } = {}) {
  const W = 420, H = 220, left = 44, right = 6, top = 16, bottom = 26;
  const plotW = W - left - right, plotH = H - top - bottom, base = top + plotH;
  const max = niceMax(Math.max(0, ...groups.flatMap(group => group.values)));
  const y = (value: number) => base - (value / max) * plotH;
  const axis = options.axis ?? format;
  const ticks = [0, max / 2, max];
  const slot = plotW / Math.max(1, groups.length);
  const every = Math.ceil(groups.length / 6); // no máximo 6 rótulos de mês, sempre mostrando o último
  const gap = 2;
  const barW = Math.max(4, Math.min(24, (slot * 0.72 - gap * (series.length - 1)) / series.length));
  const groupW = barW * series.length + gap * (series.length - 1);
  const grid = ticks.map(tick => `<line class="chart-grid${tick === 0 ? ' base' : ''}" x1="${left}" x2="${W - right}" y1="${y(tick).toFixed(1)}" y2="${y(tick).toFixed(1)}"/><text class="chart-tick" x="${left - 6}" y="${(y(tick) + 3.5).toFixed(1)}" text-anchor="end">${esc(axis(tick))}</text>`).join('');
  const bars = groups.map((group, index) => {
    const x0 = left + slot * index + (slot - groupW) / 2;
    const marks = series.map((serie, s) => {
      const value = group.values[s] ?? 0;
      const x = x0 + s * (barW + gap);
      const top = y(value);
      const label = options.labels && value > 0 ? `<text class="chart-value" x="${(x + barW / 2).toFixed(1)}" y="${(top - 4).toFixed(1)}" text-anchor="middle">${esc(format(value))}</text>` : '';
      return `<path class="mark ${serie.key}" d="${column(x, top, barW, base)}"/>${label}`;
    }).join('');
    const tip = `${group.label}: ${series.map((serie, s) => `${serie.name} ${format(group.values[s] ?? 0)}`).join(' · ')}`;
    return `<g class="chart-slot"><title>${esc(tip)}</title><rect class="hit" x="${(left + slot * index).toFixed(1)}" y="${top}" width="${slot.toFixed(1)}" height="${plotH}"/>${marks}${every === 1 || (groups.length - 1 - index) % every === 0 ? `<text class="chart-tick" x="${(left + slot * index + slot / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(group.label)}</text>` : ''}</g>`;
  }).join('');
  const legend = series.length > 1 ? `<ul class="legend">${series.map(serie => `<li><span class="key ${serie.key}" aria-hidden="true"></span>${esc(serie.name)}</li>`).join('')}</ul>` : '';
  const table = `<details class="chart-table"><summary>Ver em tabela</summary><table class="data compact"><thead><tr><th>Mês</th>${series.map(serie => `<th>${esc(serie.name)}</th>`).join('')}</tr></thead><tbody>${groups.map(group => `<tr><td>${esc(group.label)}</td>${series.map((_, s) => `<td>${esc(format(group.values[s] ?? 0))}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
  return `${legend}<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>${grid}${bars}</svg>${table}`;
}

export type BarRow = { label: string; value: number; note?: string; tip?: string };

/** Barras horizontais de uma série só (rótulo à esquerda, valor à direita). */
export function barList(rows: BarRow[], format: (value: number) => string = String) {
  const max = Math.max(1, ...rows.map(row => row.value));
  return `<ul class="hbars">${rows.map(row => {
    const width = row.value > 0 ? Math.max(5, Math.round(row.value / max * 20) * 5) : 0;
    return `<li title="${esc(row.tip ?? `${row.label}: ${format(row.value)}`)}"><span class="hbar-label">${esc(row.label)}</span><span class="hbar"><span class="w${width}"></span></span><span class="hbar-value">${esc(format(row.value))}${row.note ? ` <small>${esc(row.note)}</small>` : ''}</span></li>`;
  }).join('')}</ul>`;
}
