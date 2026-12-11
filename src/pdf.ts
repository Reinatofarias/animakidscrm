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
  w.pair('Tipo', String(lead.event_type || 'A definir')); w.pair('Data', brDate(lead.event_date)); w.pair('Cidade', String(lead.city || 'A definir'));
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
