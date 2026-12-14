// Pix "copia e cola" (BR Code estático, padrão EMV do Banco Central) com valor e identificador.
// Não confirma pagamento sozinho: a equipe confere no banco e lança o recebimento no CRM.

const field = (id: string, value: string) => id + String(value.length).padStart(2, '0') + value;

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), exigido no fim do BR Code. */
function crc16(text: string) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Tira acentos e caracteres fora do padrão (nome e cidade aceitam só letras simples). */
const plain = (text: string, max: number) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, '').trim().toUpperCase().slice(0, max);

export function pixCode({ key, name, city, cents, txid = '***' }: { key: string; name: string; city: string; cents?: number; txid?: string }) {
  if (!key.trim()) return '';
  const account = field('00', 'br.gov.bcb.pix') + field('01', key.trim());
  const id = txid === '***' ? txid : txid.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const payload = field('00', '01') + field('26', account) + field('52', '0000') + field('53', '986')
    + (cents && cents > 0 ? field('54', (cents / 100).toFixed(2)) : '') + field('58', 'BR')
    + field('59', plain(name, 25) || 'ANIMA KIDS FESTA') + field('60', plain(city, 15) || 'ROLIM DE MOURA') + field('62', field('05', id)) + '6304';
  return payload + crc16(payload);
}
