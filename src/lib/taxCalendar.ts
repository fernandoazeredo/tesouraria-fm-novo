/** Calendário Tributário — lógica pura (sem Firebase). Lê as despesas já lançadas no app e mantém só os impostos, de 2027 em diante. */
export const FIRST_YEAR = 2027
export type ExpenseRow = { id: string } & Record<string, any>
export type Bloco = 'imposto' | 'conta'
export type Etapa = 'pago' | 'previsto'
export type CalendarItem = {
  id: string
  date: string
  year: number
  month: number
  day: number
  value: number
  bloco: Bloco
  grupo: string
  descricao: string
  conta: string
  etapa: Etapa
}

export const TAX_GROUPS = ['IRPJ / CSLL', 'PIS / COFINS', 'CBS / IBS', 'INSS / DCTFWeb', 'FGTS', 'ISS', 'IRRF / Retenções', 'IPTU / Taxas', 'Parcelamento', 'Outros tributos'] as const
export const ACCOUNT_GROUPS = ['Folha e encargos', 'Colaboradores', 'Comissões e participações', 'Administrativas', 'Imóvel', 'Comerciais', 'Veículos', 'Diretoria', 'Financeiras', 'Outras contas'] as const

const TAX_EXACT = new Set(['4.03.05', '4.03.07', '4.03.08', '4.05.23', '4.05.24', '4.05.25', '4.05.26', '4.07.06', '4.07.08', '4.07.10', '4.08.03', '4.09.03', '4.09.04', '4.10.02'])
const TAX_TEXT = /\bdarf\b|\birpj\b|\bcsll\b|\bcofins\b|\bpis\b|\bdctf|\bfgts\b|\binss\b|\biss\b|\bdarm\b|\biptu\b|\bcbs\b|\bibs\b|tribut|impost|parcelamento/
const ACCOUNT_PREFIX: Record<string, (typeof ACCOUNT_GROUPS)[number]> = {
  '4.03': 'Folha e encargos', '4.04': 'Colaboradores', '4.02': 'Comissões e participações', '4.05': 'Administrativas',
  '4.07': 'Imóvel', '4.06': 'Comerciais', '4.08': 'Veículos', '4.09': 'Diretoria', '4.10': 'Financeiras',
}

const normalize = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const dateOf = (raw: unknown) => { const value = typeof raw === 'string' ? raw.slice(0, 10) : ''; return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '' }
const numberOf = (raw: unknown) => { const value = Number(raw); return Number.isFinite(value) && value > 0 ? value : 0 }

export function accountCodeOf(item: ExpenseRow) {
  const raw = String(item.expenseAccountCode || item.planoConta?.code || item.classificacaoContabil || item.categoria || '').trim()
  const match = raw.match(/^\d+(?:\.\d+)+/)
  return match ? match[0] : ''
}

export function accountNameOf(item: ExpenseRow) {
  return String(item.expenseAccountName || item.planoConta?.name || item.categoria || '').replace(/^\d+(?:\.\d+)+\s*-\s*/, '').trim()
}

/** Decide se a despesa é imposto ou conta a pagar e em qual grupo entra. */
export function classifyExpense(item: ExpenseRow): { bloco: Bloco; grupo: string } {
  const code = accountCodeOf(item)
  const text = normalize([code, accountNameOf(item), item.fornecedor, item.nome, item.subcategoria, item.descricao].join(' '))
  const isTax = code.startsWith('4.01') || code.startsWith('5.03') || TAX_EXACT.has(code) || (!code.startsWith('4.02') && TAX_TEXT.test(text))
  if (isTax) {
    let grupo: string = 'Outros tributos'
    if (/reten|\b1708\b|\b5952\b|\b2631\b|\b0561\b|\b3208\b|\birrf\b/.test(text) || ['4.05.23', '4.05.24', '4.05.25', '4.05.26', '4.07.08', '4.03.08', '4.09.04'].includes(code)) grupo = 'IRRF / Retenções'
    else if (code.startsWith('5.03') || /parcelamento/.test(text)) grupo = 'Parcelamento'
    else if (/\birpj\b|\bcsll\b|\b2372\b|\b2089\b/.test(text)) grupo = 'IRPJ / CSLL'
    else if (/\bcbs\b|\bibs\b/.test(text)) grupo = 'CBS / IBS'
    else if (/\bpis\b|\bcofins\b|\b8109\b|\b2172\b/.test(text)) grupo = 'PIS / COFINS'
    else if (/\bfgts\b/.test(text) || code === '4.03.05') grupo = 'FGTS'
    else if (/\bdctf|\binss\b|\bgps\b/.test(text) || code === '4.03.07' || code === '4.09.03') grupo = 'INSS / DCTFWeb'
    else if (/\biss\b|\bdarm\b|\bdam\b/.test(text) || code === '4.01.03') grupo = 'ISS'
    else if (/\biptu\b|taxa de lixo|\bipva\b/.test(text) || ['4.07.06', '4.07.10', '4.08.03'].includes(code)) grupo = 'IPTU / Taxas'
    return { bloco: 'imposto', grupo }
  }
  return { bloco: 'conta', grupo: ACCOUNT_PREFIX[code.slice(0, 4)] ?? 'Outras contas' }
}

/** Pago = status pago/arquivado. Previsto = aprovado, enviado à Tesouraria ou agendado (com data). */
export function calendarItems(expenses: ExpenseRow[]): CalendarItem[] {
  const out: CalendarItem[] = []
  for (const item of expenses) {
    const status = String(item.status || '')
    const etapa: Etapa | null = ['pago', 'arquivado'].includes(status) ? 'pago' : ['aprovado', 'enviado_tesouraria', 'agendado'].includes(status) ? 'previsto' : null
    if (!etapa) continue
    const date = dateOf(item.paymentDate) || dateOf(item.dataVencimento) || dateOf(item.vencimento)
    const value = numberOf(item.valorTotal)
    if (!date || !value) continue
    const [year, month, day] = date.split('-').map(Number)
    if (year < FIRST_YEAR) continue
    const { bloco, grupo } = classifyExpense(item)
    if (bloco !== 'imposto') continue
    out.push({ id: item.id, date, year, month, day, value, bloco, grupo, etapa, descricao: String(item.fornecedor || item.nome || 'Despesa'), conta: [accountCodeOf(item), accountNameOf(item)].filter(Boolean).join(' - ') })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || b.value - a.value)
}

/** Abas de ano criadas sozinhas: de 2027 até o ano atual ou o último ano com imposto lançado. */
export function availableYears(items: CalendarItem[], currentYear: number) {
  const last = Math.max(FIRST_YEAR, currentYear, ...items.map(item => item.year))
  return Array.from({ length: last - FIRST_YEAR + 1 }, (_, index) => FIRST_YEAR + index)
}

/** Ano aberto ao entrar: o atual, ou 2027 enquanto ele não chega. */
export function defaultYear(currentYear: number) {
  return Math.max(FIRST_YEAR, currentYear)
}

export function sumBy(items: CalendarItem[], predicate: (item: CalendarItem) => boolean) {
  return Math.round(items.filter(predicate).reduce((total, item) => total + item.value, 0) * 100) / 100
}

/** Provisão mensal sugerida para IRPJ/CSLL: média das guias trimestrais pagas no ano ÷ 3 (cada DARF = um trimestre). */
export function irpjMonthlyProvision(items: CalendarItem[], year: number) {
  const paid = items.filter(item => item.year === year && item.etapa === 'pago' && item.grupo === 'IRPJ / CSLL')
  if (!paid.length) return 0
  return Math.round(paid.reduce((total, item) => total + item.value, 0) / paid.length / 3 * 100) / 100
}
