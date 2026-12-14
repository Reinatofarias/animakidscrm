import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';
import { logoJpeg } from './logo.ts';
import { brand } from './config.ts';
import type { Row } from './db.ts';
import type { Settings } from './settings.ts';

const navy = rgb(21 / 255, 33 / 255, 105 / 255);
const pink = rgb(236 / 255, 3 / 255, 91 / 255);
const gray = rgb(.4, .42, .5);
const line = rgb(.88, .89, .92);
const A4 = [595.28, 841.89] as const;
const margin = 56;

const brDate = (value: unknown) => value ? String(value).slice(0, 10).split('-').reverse().join('/') : 'A definir';
const money = (cents: unknown) => cents == null ? 'A definir' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(cents) / 100);
const phone = (value: unknown) => {
  const match = String(value ?? '').replace(/^55/, '').match(/^(\d{2})(\d{4,5})(\d{4})$/);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : String(value ?? '');
};

/** Escreve textos com quebra de linha automática e nova página quando necessário. */
class Writer {
  page!: PDFPage;
  y = 0;
  doc: PDFDocument;
  regular: PDFFont;
  bold: PDFFont;
  constructor(doc: PDFDocument, regular: PDFFont, bold: PDFFont) {
    this.doc = doc;
    this.regular = regular;
    this.bold = bold;
    this.addPage();
  }
  addPage() { this.page = this.doc.addPage([...A4]); this.y = A4[1] - margin; }
  safe(text: string, font = this.regular) {
    return [...text.replace(/\r/g, '').replace(/→/g, '->')].map(char => {
      if (char === '\n') return char;
      try { font.encodeText(char); return char; } catch { return '?'; }
    }).join('');
  }
  ensure(height: number) { if (this.y - height < margin) this.addPage(); }
  text(value: string, { size = 11, font = this.regular, color = navy, gap = 4, indent = 0 } = {}) {
    const width = A4[0] - margin * 2 - indent;
    for (const paragraph of this.safe(value, font).split('\n')) {
      const words = paragraph.split(/\s+/);
      let current = '';
      const flush = () => { this.ensure(size + gap); this.page.drawText(current, { x: margin + indent, y: this.y - size, size, font, color }); this.y -= size + gap; current = ''; };
      for (const word of words) {
        const attempt = current ? current + ' ' + word : word;
        if (font.widthOfTextAtSize(attempt, size) > width && current) { flush(); current = word; } else current = attempt;
      }
      flush();
    }
  }
  space(amount = 10) { this.y -= amount; }
  rule() { this.ensure(12); this.page.drawLine({ start: { x: margin, y: this.y }, end: { x: A4[0] - margin, y: this.y }, thickness: 1, color: line }); this.y -= 12; }
  pair(label: string, value: string) {
    this.ensure(16);
    this.page.drawText(this.safe(label, this.regular), { x: margin, y: this.y - 10.5, size: 10.5, font: this.regular, color: gray });
    const before = this.y;
    this.text(value || '-', { size: 10.5, font: this.bold, indent: 140 });
    if (this.y > before - 16) this.y = before - 16;
  }
}

async function start(title: string, subtitle: string) {
  const doc = await PDFDocument.create();
  doc.setTitle(title); doc.setAuthor(brand.name); doc.setCreator(brand.name);
  const writer = new Writer(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold));
  const logo = await doc.embedJpg(Buffer.from(logoJpeg, 'base64'));
  writer.page.drawRectangle({ x: 0, y: A4[1] - 8, width: A4[0], height: 8, color: pink });
  writer.page.drawImage(logo, { x: margin, y: A4[1] - margin - 52, width: 52, height: 52 });
  writer.page.drawText(brand.name, { x: margin + 66, y: A4[1] - margin - 20, size: 16, font: writer.bold, color: navy });
  writer.page.drawText('A diversão vai até você!', { x: margin + 66, y: A4[1] - margin - 38, size: 10.5, font: writer.regular, color: gray });
  writer.y = A4[1] - margin - 80;
  writer.text(title, { size: 20, font: writer.bold, color: pink, gap: 6 });
  writer.text(subtitle, { size: 10.5, color: gray });
  writer.space(6); writer.rule();
  return writer;
}

function footer(writer: Writer) {
  const contact = [brand.whatsapp ? 'WhatsApp ' + phone(brand.whatsapp) : '', 'Instagram @animakidsfestarm'].filter(Boolean).join('  ·  ');
  for (const page of writer.doc.getPages()) {
    page.drawLine({ start: { x: margin, y: 44 }, end: { x: A4[0] - margin, y: 44 }, thickness: 1, color: line });
    page.drawText(writer.safe(contact), { x: margin, y: 30, size: 9, font: writer.regular, color: gray });
  }
}

export async function proposalPdf(lead: Row, settings: Settings, author: string) {
  const issued = new Date();
  const today = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(issued);
  const valid = new Date(issued.getTime() + Number(settings.proposal_validity_days) * 86_400_000);
  const until = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(valid);
  const w = await start('Proposta comercial', `Proposta nº ${lead.id} · emitida em ${today} · válida até ${until}`);
  w.text('Cliente', { size: 12.5, font: w.bold }); w.space(4);
  w.pair('Nome', String(lead.contact_name)); w.pair('WhatsApp', phone(lead.phone));
  w.space(8); w.text('Evento', { size: 12.5, font: w.bold }); w.space(4);
  w.pair('Tipo', String(lead.event_type || 'A definir')); w.pair('Data', brDate(lead.event_date)); w.pair('Local', (lead.city ? String(lead.city) + ', ' : '') + brand.serviceArea);
  w.space(8); w.text('O que está incluso', { size: 12.5, font: w.bold }); w.space(4);
  for (const item of String(lead.proposal_notes || settings.proposal_included).split('\n').map(text => text.trim()).filter(Boolean)) w.text('•  ' + item, { size: 10.5, indent: 6 });
  w.space(10);
  w.ensure(60);
  w.page.drawRectangle({ x: margin, y: w.y - 46, width: A4[0] - margin * 2, height: 46, color: rgb(.96, .97, 1), borderColor: line, borderWidth: 1 });
  w.page.drawText('Valor total', { x: margin + 14, y: w.y - 28, size: 11, font: w.regular, color: gray });
  const total = w.safe(money(lead.proposal_cents), w.bold);
  w.page.drawText(total, { x: A4[0] - margin - 14 - w.bold.widthOfTextAtSize(total, 18), y: w.y - 31, size: 18, font: w.bold, color: navy });
  w.y -= 62;
  w.text('Condições', { size: 12.5, font: w.bold }); w.space(4);
  for (const item of settings.proposal_conditions.split('\n').map(text => text.trim()).filter(Boolean)) w.text('•  ' + item, { size: 10.5, indent: 6 });
  w.text(`•  Proposta válida por ${settings.proposal_validity_days} dias, até ${until}.`, { size: 10.5, indent: 6 });
  w.space(18); w.text('Atenciosamente,', { size: 10.5 }); w.text(`${author} · ${brand.name}`, { size: 10.5, font: w.bold });
  footer(w);
  return w.doc.save();
}

export async function imageTermPdf(lead: Row) {
  const w = await start('Termo de autorização de uso de imagem', 'Lei Geral de Proteção de Dados (Lei 13.709/2018, art. 14) e Estatuto da Criança e do Adolescente');
  w.text(`Eu, ${lead.contact_name}, responsável legal pela(s) criança(s) indicada(s) abaixo, autorizo a ${brand.name} a registrar e publicar fotos e vídeos feitos durante o evento de ${brDate(lead.event_date)}${lead.city ? ', em ' + lead.city : ''}, nas condições a seguir.`, { size: 10.5, gap: 5 });
  w.space(6);
  const clauses = [
    'Finalidade: divulgação dos serviços da Anima Kids Festa no Instagram, WhatsApp, site e materiais impressos.',
    'Não serão publicados nome completo, endereço, escola ou qualquer dado que identifique a criança além da imagem.',
    'A autorização é gratuita e não gera pagamento de qualquer espécie.',
    'Posso revogar esta autorização a qualquer momento pelo WhatsApp da empresa. Publicações novas param imediatamente e as já feitas são removidas em até 15 dias.',
    'As imagens ficam guardadas apenas enquanto forem usadas na divulgação.'
  ];
  clauses.forEach((clause, index) => w.text(`${index + 1}. ${clause}`, { size: 10.5, gap: 5, indent: 4 }));
  w.space(14);
  w.text('Criança(s) autorizada(s)', { size: 12, font: w.bold }); w.space(10);
  for (let i = 0; i < 3; i++) { w.ensure(30); w.page.drawLine({ start: { x: margin, y: w.y - 14 }, end: { x: A4[0] - margin, y: w.y - 14 }, thickness: .8, color: gray }); w.y -= 30; }
  w.space(10);
  w.pair('Responsável', String(lead.contact_name)); w.pair('WhatsApp', phone(lead.phone));
  w.pair('CPF do responsável', ''); w.space(30);
  w.ensure(60);
  w.page.drawLine({ start: { x: margin, y: w.y }, end: { x: margin + 240, y: w.y }, thickness: .8, color: navy });
  w.page.drawLine({ start: { x: A4[0] - margin - 160, y: w.y }, end: { x: A4[0] - margin, y: w.y }, thickness: .8, color: navy });
  w.y -= 14;
  w.page.drawText('Assinatura do responsável', { x: margin, y: w.y, size: 9.5, font: w.regular, color: gray });
  w.page.drawText('Data', { x: A4[0] - margin - 160, y: w.y, size: 9.5, font: w.regular, color: gray });
  footer(w);
  return w.doc.save();
}

const stamp = (value: unknown) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(String(value)));
const lines = (text: string) => text.split('\n').map(item => item.trim()).filter(Boolean);
const companyLine = (settings: Settings) => [settings.company_name, settings.company_doc && 'CPF/CNPJ ' + settings.company_doc, settings.company_address].filter(Boolean).join(', ');

function signatures(w: Writer, left: string, right: string) {
  w.space(40); w.ensure(60);
  const half = (A4[0] - margin * 2 - 30) / 2;
  w.page.drawLine({ start: { x: margin, y: w.y }, end: { x: margin + half, y: w.y }, thickness: .8, color: navy });
  w.page.drawLine({ start: { x: A4[0] - margin - half, y: w.y }, end: { x: A4[0] - margin, y: w.y }, thickness: .8, color: navy });
  w.y -= 14;
  w.page.drawText(w.safe(left), { x: margin, y: w.y, size: 9.5, font: w.regular, color: gray });
  w.page.drawText(w.safe(right), { x: A4[0] - margin - half, y: w.y, size: 9.5, font: w.regular, color: gray });
}

/** Contrato de locação da carretinha, com os dados do evento, valores e o registro do aceite eletrônico. */
export async function contractPdf(lead: Row, settings: Settings, received: number, deposit: number) {
  const w = await start('Contrato de prestação de serviço', `Contrato nº ${lead.id} · ${brand.name}`);
  w.text('Partes', { size: 12.5, font: w.bold }); w.space(4);
  w.text(`CONTRATADA: ${companyLine(settings)}.`, { size: 10.5, gap: 5 });
  w.text(`CONTRATANTE: ${lead.contact_name}, WhatsApp ${phone(lead.phone)}, CPF ____________________.`, { size: 10.5, gap: 5 });
  w.space(8); w.text('Evento', { size: 12.5, font: w.bold }); w.space(4);
  w.pair('Tipo', String(lead.event_type || 'A definir')); w.pair('Data', brDate(lead.event_date));
  w.pair('Horário', [lead.setup_time && 'chegada da equipe ' + lead.setup_time, lead.start_time && 'início ' + lead.start_time].filter(Boolean).join(' · ') || 'A combinar');
  w.pair('Local', (lead.city ? String(lead.city) + ', ' : '') + brand.serviceArea);
  w.space(8); w.text('Serviço contratado', { size: 12.5, font: w.bold }); w.space(4);
  for (const item of lines(String(lead.proposal_notes || settings.proposal_included))) w.text('•  ' + item, { size: 10.5, indent: 6 });
  w.space(8); w.text('Valores', { size: 12.5, font: w.bold }); w.space(4);
  w.pair('Valor total', money(lead.proposal_cents));
  if (deposit) w.pair('Sinal', money(deposit) + ` (${settings.deposit_percent}%)`);
  w.pair('Já recebido', money(received));
  if (lead.proposal_cents != null) w.pair('Saldo', money(Math.max(Number(lead.proposal_cents) - received, 0)));
  w.space(8); w.text('Condições', { size: 12.5, font: w.bold }); w.space(4);
  lines(settings.contract_clauses + '\n' + settings.proposal_conditions).forEach((item, index) => w.text(`${index + 1}. ${item}`, { size: 10.5, gap: 5, indent: 4 }));
  if (lead.accepted_at) {
    w.space(8); w.text('Aceite eletrônico', { size: 12.5, font: w.bold }); w.space(4);
    w.text(`A proposta foi aceita pelo link enviado ao WhatsApp do contratante em ${stamp(lead.accepted_at)} (horário de Brasília), pelo IP ${lead.accepted_ip || '-'}, no aparelho: ${String(lead.accepted_agent || '-').slice(0, 160)}.`, { size: 9.5, color: gray });
  }
  w.space(10); w.text(`${settings.company_address || brand.serviceArea}, ${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'America/Sao_Paulo' }).format(new Date())}.`, { size: 10.5 });
  signatures(w, settings.company_name || brand.name, String(lead.contact_name));
  footer(w);
  return w.doc.save();
}

/** Recibo dos pagamentos recebidos do evento (ou de um pagamento só). */
export async function receiptPdf(lead: Row, settings: Settings, payments: Row[]) {
  const total = payments.reduce((sum, item) => sum + Number(item.amount_cents), 0);
  const w = await start('Recibo', `Evento nº ${lead.id} · emitido em ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date())}`);
  w.ensure(60);
  w.page.drawRectangle({ x: margin, y: w.y - 46, width: A4[0] - margin * 2, height: 46, color: rgb(.96, .97, 1), borderColor: line, borderWidth: 1 });
  w.page.drawText('Valor recebido', { x: margin + 14, y: w.y - 28, size: 11, font: w.regular, color: gray });
  const value = w.safe(money(total), w.bold);
  w.page.drawText(value, { x: A4[0] - margin - 14 - w.bold.widthOfTextAtSize(value, 18), y: w.y - 31, size: 18, font: w.bold, color: navy });
  w.y -= 62;
  w.text(`Recebemos de ${lead.contact_name} a quantia de ${money(total)}, referente à locação da carretinha ${brand.name} para o evento de ${brDate(lead.event_date)}${lead.city ? ', em ' + lead.city : ''}.`, { size: 10.5, gap: 5 });
  w.space(8); w.text('Pagamentos', { size: 12.5, font: w.bold }); w.space(4);
  for (const item of payments) w.pair(brDate(item.paid_on), `${money(item.amount_cents)} · ${item.category}${item.method ? ' · ' + item.method : ''}${item.description ? ' · ' + item.description : ''}`);
  if (lead.proposal_cents != null) {
    w.space(6); w.pair('Valor do contrato', money(lead.proposal_cents));
    w.pair('Saldo a pagar', money(Math.max(Number(lead.proposal_cents) - total, 0)));
  }
  w.space(10); w.text(`Emitido por ${companyLine(settings)}.`, { size: 10.5 });
  signatures(w, settings.company_name || brand.name, 'Data');
  footer(w);
  return w.doc.save();
}

export type ClosingData = {
  month: string; label: string; leads: number; confirmed: number; booked: number; income: number; expense: number; due: number;
  byCategory: Row[]; events: Row[]; channels: Row[]; links: Row[];
};
/** Fechamento do mês: resultado, recebimentos e despesas por categoria, festas do mês e custo por canal. */
export async function closingPdf(data: ClosingData) {
  const w = await start('Fechamento do mês', `${data.label} · gerado em ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date())}`);
  w.ensure(70);
  const boxes: [string, string][] = [['Recebido', money(data.income)], ['Despesas', money(data.expense)], ['Resultado', money(data.income - data.expense)]];
  const width = (A4[0] - margin * 2 - 20) / 3;
  boxes.forEach(([label, value], index) => {
    const x = margin + index * (width + 10);
    w.page.drawRectangle({ x, y: w.y - 52, width, height: 52, color: rgb(.96, .97, 1), borderColor: line, borderWidth: 1 });
    w.page.drawText(label, { x: x + 10, y: w.y - 18, size: 9.5, font: w.regular, color: gray });
    w.page.drawText(w.safe(value, w.bold), { x: x + 10, y: w.y - 40, size: 15, font: w.bold, color: index === 2 && data.income - data.expense < 0 ? pink : navy });
  });
  w.y -= 68;
  w.pair('Novos contatos', String(data.leads));
  w.pair('Festas no mês', `${data.confirmed} confirmada${data.confirmed === 1 ? '' : 's'} · ${money(data.booked)} fechados`);
  w.pair('Falta receber', money(data.due) + ' (todos os eventos confirmados)');
  const section = (title: string) => { w.space(10); w.text(title, { size: 12.5, font: w.bold }); w.space(4); };
  const incomes = data.byCategory.filter(row => row.kind === 'in');
  const expenses = data.byCategory.filter(row => row.kind === 'out');
  section('Recebimentos por categoria');
  if (incomes.length) incomes.forEach(row => w.pair(String(row.category), money(row.total))); else w.text('Nenhum recebimento no mês.', { size: 10.5, color: gray });
  section('Despesas por categoria');
  if (expenses.length) expenses.forEach(row => w.pair(String(row.category), money(row.total))); else w.text('Nenhuma despesa no mês.', { size: 10.5, color: gray });
  section('Festas do mês');
  if (data.events.length) data.events.forEach(row => w.pair(brDate(row.event_date), `${row.contact_name} · ${money(row.proposal_cents)} · recebido ${money(row.received)}`));
  else w.text('Nenhuma festa confirmada neste mês.', { size: 10.5, color: gray });
  section('De onde vieram os contatos');
  if (data.channels.length) data.channels.forEach(row => w.pair(String(row.source).replace(/_/g, ' '), `${row.leads} contato${Number(row.leads) === 1 ? '' : 's'} · ${row.confirmed} fechado${Number(row.confirmed) === 1 ? '' : 's'}`));
  else w.text('Nenhum contato novo no mês.', { size: 10.5, color: gray });
  if (data.links.length) {
    section('Custo por canal (links com investimento)');
    data.links.forEach(row => w.pair(String(row.name), `investido ${money(row.cost_cents)} · ${row.leads} contato${Number(row.leads) === 1 ? '' : 's'} (${Number(row.leads) ? money(Math.round(Number(row.cost_cents) / Number(row.leads))) + ' cada' : '-'}) · ${row.confirmed} fechado${Number(row.confirmed) === 1 ? '' : 's'}${Number(row.confirmed) ? ' (' + money(Math.round(Number(row.cost_cents) / Number(row.confirmed))) + ' por festa)' : ''}`));
    w.text('O investimento é o total informado no link, e os contatos contam desde a criação do link.', { size: 9, color: gray });
  }
  footer(w);
  return w.doc.save();
}

const blue = rgb(59 / 255, 91 / 255, 219 / 255);
const soft = rgb(.93, .94, .96);

type ReportData = {
  from: string; to: string; leads: number; confirmed: number; revenue: number; lost: number; conversion: number; income: number; expense: number;
  sources: Row[]; forms: Row[]; reasons: Row[]; months: Row[]; stages: Row[];
};
type Labels = { month: (value: string) => string; stage: (value: string) => string; source: (value: unknown) => string; axisMoney: (cents: number) => string };

export async function reportPdf(data: ReportData, labels: Labels) {
  const now = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date());
  const w = await start('Relatório comercial', `De ${brDate(data.from)} a ${brDate(data.to)} · gerado em ${now}`);
  const width = A4[0] - margin * 2;
  const pct = (value: number) => (value * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  const cash = (cents: unknown) => w.safe(money(cents));
  const heading = (title: string, need = 40) => { w.ensure(need); w.space(6); w.text(title, { size: 13, font: w.bold }); w.space(4); };

  // Números principais em 3 colunas x 2 linhas.
  const kpis: [string, string][] = [
    ['Leads no período', String(data.leads)], ['Eventos fechados', String(data.confirmed)], ['Taxa de fechamento', pct(data.conversion)],
    ['Valor fechado', money(data.revenue)], ['Ticket médio', data.confirmed ? money(Math.round(data.revenue / data.confirmed)) : '-'], ['Perdidos', String(data.lost)]
  ];
  const boxW = (width - 16) / 3, boxH = 50;
  w.ensure(boxH * 2 + 20);
  kpis.forEach(([label, value], index) => {
    const x = margin + (index % 3) * (boxW + 8), y = w.y - Math.floor(index / 3) * (boxH + 8) - boxH;
    w.page.drawRectangle({ x, y, width: boxW, height: boxH, color: rgb(.97, .975, 1), borderColor: line, borderWidth: 1 });
    w.page.drawText(w.safe(label), { x: x + 10, y: y + boxH - 17, size: 9, font: w.regular, color: gray });
    w.page.drawText(w.safe(value, w.bold), { x: x + 10, y: y + 11, size: 15, font: w.bold, color: navy });
  });
  w.y -= boxH * 2 + 18;

  /** Colunas agrupadas: duas séries, eixo com 0, metade e teto. */
  const columns = (title: string, rows: number[][], names: [string, string], axis: (value: number) => string, valueLabels: boolean) => {
    const H = 150;
    heading(title, H + 70);
    // legenda
    let lx = margin;
    names.forEach((name, i) => {
      w.page.drawRectangle({ x: lx, y: w.y - 9, width: 9, height: 9, color: i ? pink : blue });
      w.page.drawText(w.safe(name), { x: lx + 13, y: w.y - 8.5, size: 9, font: w.regular, color: navy });
      lx += 13 + w.regular.widthOfTextAtSize(name, 9) + 16;
    });
    w.y -= 20;
    const left = margin + 52, plotW = width - 52, base = w.y - H, top = w.y;
    const highest = Math.max(0, ...rows.flat());
    const power = highest > 0 ? 10 ** Math.floor(Math.log10(highest)) : 1;
    const max = highest > 0 ? [1, 2, 2.5, 5, 10].map(step => step * power).find(step => step >= highest)! : 1;
    for (const tick of [0, max / 2, max]) {
      const y = base + (tick / max) * H;
      w.page.drawLine({ start: { x: left, y }, end: { x: left + plotW, y }, thickness: tick ? .5 : 1, color: tick ? soft : gray });
      const text = w.safe(axis(tick));
      if (text) w.page.drawText(text, { x: left - 6 - w.regular.widthOfTextAtSize(text, 8), y: y - 3, size: 8, font: w.regular, color: gray });
    }
    const slot = plotW / Math.max(1, rows.length), barW = Math.min(22, (slot * .72 - 2) / 2);
    rows.forEach((values, index) => {
      const x0 = left + slot * index + (slot - (barW * 2 + 2)) / 2;
      values.forEach((value, s) => {
        const h = (value / max) * H;
        const x = x0 + s * (barW + 2);
        if (h > 0) w.page.drawRectangle({ x, y: base, width: barW, height: h, color: s ? pink : blue });
        if (valueLabels && value > 0) {
          const label = String(value);
          w.page.drawText(label, { x: x + barW / 2 - w.bold.widthOfTextAtSize(label, 7.5) / 2, y: base + h + 3, size: 7.5, font: w.bold, color: navy });
        }
      });
      if ((rows.length - 1 - index) % Math.ceil(rows.length / 8)) return;
      const label = w.safe(labels.month(String(data.months[index].month)));
      w.page.drawText(label, { x: left + slot * index + slot / 2 - w.regular.widthOfTextAtSize(label, 8) / 2, y: base - 12, size: 8, font: w.regular, color: gray });
    });
    w.y = top - H - 24;
  };

  /** Barras horizontais de uma série. */
  const bars = (title: string, rows: { label: string; value: number; note: string }[]) => {
    heading(title, Math.min(rows.length, 4) * 18 + 40);
    if (!rows.length) { w.text('Sem dados no período.', { size: 10, color: gray }); return; }
    const labelW = 130, noteW = 140, barMax = width - labelW - noteW - 16;
    const max = Math.max(1, ...rows.map(row => row.value));
    for (const row of rows) {
      w.ensure(18);
      const y = w.y - 12;
      const label = w.safe(row.label);
      let shown = label;
      while (shown.length > 3 && w.regular.widthOfTextAtSize(shown, 9.5) > labelW - 6) shown = shown.slice(0, -2);
      w.page.drawText(shown === label ? label : shown + '...', { x: margin, y, size: 9.5, font: w.regular, color: navy });
      w.page.drawRectangle({ x: margin + labelW, y: y - 1, width: barMax, height: 9, color: soft });
      if (row.value > 0) w.page.drawRectangle({ x: margin + labelW, y: y - 1, width: Math.max(3, row.value / max * barMax), height: 9, color: blue });
      const note = w.safe(`${row.value}${row.note ? '  ' + row.note : ''}`);
      w.page.drawText(note, { x: margin + labelW + barMax + 10, y, size: 9.5, font: w.bold, color: navy });
      w.y -= 18;
    }
  };

  /** Tabela simples com colunas de largura fixa. */
  const table = (title: string, head: string[], rows: string[][], widths: number[]) => {
    heading(title, 60);
    if (!rows.length) { w.text('Sem dados no período.', { size: 10, color: gray }); return; }
    const draw = (cells: string[], font: PDFFont, color = navy) => {
      w.ensure(18);
      let x = margin;
      cells.forEach((cell, i) => {
        let text = w.safe(cell, font);
        while (text.length > 3 && font.widthOfTextAtSize(text, 9.5) > widths[i] * width - 6) text = text.slice(0, -2);
        w.page.drawText(text, { x, y: w.y - 11, size: 9.5, font, color });
        x += widths[i] * width;
      });
      w.y -= 16;
      w.page.drawLine({ start: { x: margin, y: w.y + 2 }, end: { x: margin + width, y: w.y + 2 }, thickness: .5, color: line });
    };
    draw(head, w.bold, gray);
    for (const row of rows) draw(row, w.regular);
  };

  columns('Leads e fechamentos por mês', data.months.map(row => [Number(row.leads), Number(row.confirmed)]), ['Leads', 'Fechados'], value => Number.isInteger(value) ? String(value) : '', true);
  w.text('Fechados: leads que chegaram no mês e hoje estão como evento confirmado.', { size: 8.5, color: gray });
  columns('Entradas e saídas por mês', data.months.map(row => [Number(row.income), Number(row.expense)]), ['Entradas', 'Saídas'], labels.axisMoney, false);
  w.text(`No período: entradas ${cash(data.income)}, saídas ${cash(data.expense)}, saldo ${cash(data.income - data.expense)}.`, { size: 9, color: gray });
  bars('De onde vêm os clientes', data.sources.map(row => ({ label: labels.source(row.source), value: Number(row.leads), note: `${row.confirmed} fechados` })));
  bars('Funil agora', data.stages.map(row => ({ label: labels.stage(String(row.stage)), value: Number(row.total), note: Number(row.value) ? money(row.value) : '' })));
  table('Por página de captura', ['Página', 'Leads', 'Fechados', 'Valor'], data.forms.map(row => [String(row.name || '-'), String(row.leads), String(row.confirmed), money(row.revenue)]), [.46, .16, .16, .22]);
  table('Motivos de perda', ['Motivo', 'Quantidade'], data.reasons.map(row => [String(row.reason || '-'), String(row.total)]), [.7, .3]);
  footer(w);
  return w.doc.save();
}
