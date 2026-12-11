import { db, json } from './db.ts';

/** Textos do modelo de proposta, editáveis em CRM > Ajustes. */
export const settingDefaults = {
  proposal_included: 'Carretinha parque Anima Kids Festa montada no local do evento.\nTransporte, montagem e desmontagem.',
  proposal_conditions: 'Reserva da data mediante confirmação da proposta.\nForma de pagamento a combinar com a equipe.',
  proposal_validity_days: '7'
};
export type Settings = typeof settingDefaults;
export type SettingKey = keyof Settings;

export async function getSettings(): Promise<Settings> {
  const rows = await db.all('SELECT key, value FROM settings');
  const stored = Object.fromEntries(rows.map(row => [row.key, json<string>(row.value, '')]));
  return { ...settingDefaults, ...Object.fromEntries(Object.entries(stored).filter(([key]) => Object.hasOwn(settingDefaults, key))) } as Settings;
}

export async function saveSettings(fields: Record<string, string>) {
  const included = (fields.proposal_included || '').trim();
  const conditions = (fields.proposal_conditions || '').trim();
  const days = (fields.proposal_validity_days || '').trim();
  if (included.length > 2000 || conditions.length > 2000) return 'Use até 2.000 caracteres em cada texto.';
  if (!/^\d{1,3}$/.test(days) || Number(days) < 1) return 'Informe a validade da proposta em dias, de 1 a 999.';
  for (const [key, value] of Object.entries({ proposal_included: included, proposal_conditions: conditions, proposal_validity_days: days })) {
    await db.run('INSERT INTO settings (key,value,updated_at) VALUES (?,?::jsonb,now()) ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_at=now()', key, JSON.stringify(value));
  }
  return '';
}
