import { useEffect, useMemo, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { ACCOUNT_GROUPS, TAX_GROUPS, availableYears, calendarItems, irpjMonthlyProvision, sumBy, type CalendarItem, type ExpenseRow } from '../lib/taxCalendar'
import './TaxCalendarPage.css'

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const compact = (value: number) => value >= 1e6 ? 'R$ ' + (value / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi' : value >= 1e4 ? 'R$ ' + (value / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : money.format(value)
const pct = (value: number) => (value * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const WEEK = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
const TAX_COLORS = ['#c0392b', '#2e86de', '#8e44ad', '#16a085', '#27ae60', '#d35400', '#7f8c8d', '#b7950b', '#5d6d7e', '#a04000']
const ACCOUNT_COLORS = ['#1f618d', '#117864', '#7d3c98', '#2874a6', '#b9770e', '#a93226', '#566573', '#6c3483', '#1e8449', '#839192']
const colorOf = (item: Pick<CalendarItem, 'bloco' | 'grupo'>) => item.bloco === 'imposto'
  ? TAX_COLORS[Math.max(0, (TAX_GROUPS as readonly string[]).indexOf(item.grupo)) % TAX_COLORS.length]
  : ACCOUNT_COLORS[Math.max(0, (ACCOUNT_GROUPS as readonly string[]).indexOf(item.grupo)) % ACCOUNT_COLORS.length]

type Filter = 'tudo' | 'imposto' | 'conta'

function useExpenses() {
  const [rows, setRows] = useState<ExpenseRow[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => onSnapshot(collection(db, 'expenses'), snapshot => {
    setRows(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))); setLoaded(true); setError('')
  }, err => { setError(err.message || 'Falha na consulta'); setLoaded(true) }), [])
  return { rows, loaded, error }
}

export function TaxCalendarPage() {
  const { rows, loaded, error } = useExpenses()
  const currentYear = new Date().getFullYear()
  const all = useMemo(() => calendarItems(rows), [rows])
  const years = useMemo(() => availableYears(all, currentYear), [all, currentYear])
  const [year, setYear] = useState(currentYear)
  const [filter, setFilter] = useState<Filter>('tudo')
  const yearItems = all.filter(item => item.year === year)
  const shown = filter === 'tudo' ? yearItems : yearItems.filter(item => item.bloco === filter)
  const prevItems = all.filter(item => item.year === year - 1)

  const pagoTotal = sumBy(shown, item => item.etapa === 'pago')
  const previstoTotal = sumBy(shown, item => item.etapa === 'previsto')
  const impostosAno = sumBy(yearItems, item => item.bloco === 'imposto' && item.etapa === 'pago')
  const contasAno = sumBy(yearItems, item => item.bloco === 'conta' && item.etapa === 'pago')
  const impostosAnt = sumBy(prevItems, item => item.bloco === 'imposto' && item.etapa === 'pago')
  const contasAnt = sumBy(prevItems, item => item.bloco === 'conta' && item.etapa === 'pago')
  const provisao = irpjMonthlyProvision(all, year)

  const byMonth = MONTHS.map((_, index) => {
    const items = shown.filter(item => item.month === index + 1)
    return { month: index + 1, items, impostos: sumBy(items, item => item.bloco === 'imposto'), contas: sumBy(items, item => item.bloco === 'conta'), total: sumBy(items, () => true) }
  })
  const maxMonth = Math.max(1, ...byMonth.map(month => month.total))
  const heaviest = byMonth.reduce((a, b) => (b.total > a.total ? b : a), byMonth[0])

  const groups = Array.from(new Set(shown.map(item => item.bloco + '|' + item.grupo))).map(key => {
    const [bloco, grupo] = key.split('|') as [CalendarItem['bloco'], string]
    const items = shown.filter(item => item.bloco === bloco && item.grupo === grupo)
    return { bloco, grupo, pago: sumBy(items, item => item.etapa === 'pago'), previsto: sumBy(items, item => item.etapa === 'previsto'), total: sumBy(items, () => true), qtd: items.length }
  }).sort((a, b) => (a.bloco === b.bloco ? b.total - a.total : a.bloco === 'imposto' ? -1 : 1))
  const groupsTotal = groups.reduce((total, group) => total + group.total, 0) || 1

  const compare = (atual: number, anterior: number) => anterior > 0 ? (atual - anterior) / anterior : null

  return (
    <section className="tax-cal">
      <header className="page-card tax-cal-hero">
        <div>
          <h1>Calendário Tributário e Contas a Pagar</h1>
          <p className="tax-cal-company">FLÁVIO MARQUES ADVOGADOS ASSOCIADOS</p>
          <p className="tax-cal-ids">CNPJ <b>04.344.462/0001-87</b> · Rio de Janeiro – RJ</p>
        </div>
        <div className="tax-cal-badges">
          <span className="tax-cal-badge">LUCRO PRESUMIDO</span>
          <span className="tax-cal-badge2">ISS fixo · sociedade uniprofissional</span>
          <span className="tax-cal-badge2">2027: CBS/IBS com redução de 30% (art. 127, LC 214/2025)</span>
        </div>
        <p className="tax-cal-lead">Montado automaticamente com as despesas lançadas no app: o que foi <b>pago</b> entra com data e valor reais; o que está aprovado, enviado à Tesouraria ou agendado aparece como <b>previsto</b>.</p>
      </header>

      <nav className="tax-cal-years" aria-label="Ano">
        {years.map(item => <button key={item} type="button" aria-pressed={item === year} onClick={() => setYear(item)}>{item}</button>)}
        <button type="button" aria-pressed={year === years[years.length - 1] + 1} onClick={() => setYear(years[years.length - 1] + 1)}>{years[years.length - 1] + 1}</button>
      </nav>

      <div className="tax-cal-filters" role="group" aria-label="Mostrar">
        {([['tudo', 'Tudo'], ['imposto', 'Impostos'], ['conta', 'Contas a pagar']] as const).map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
      </div>

      {error && <section className="page-card" role="alert"><p>Não foi possível carregar as despesas: {error}</p></section>}
      {!loaded && <section className="page-card" role="status"><p>Carregando…</p></section>}

      <section className="tax-cal-kpis">
        <div className="page-card tax-kpi" style={{ ['--k' as string]: '#1e8449' }}><p className="lbl">Pago em {year}</p><p className="val">{compact(pagoTotal)}</p><p className="sub">{shown.filter(item => item.etapa === 'pago').length} lançamentos</p></div>
        <div className="page-card tax-kpi" style={{ ['--k' as string]: '#b9770e' }}><p className="lbl">Previsto a pagar</p><p className="val">{compact(previstoTotal)}</p><p className="sub">Aprovado / agendado</p></div>
        <div className="page-card tax-kpi" style={{ ['--k' as string]: '#c0392b' }}><p className="lbl">Impostos pagos</p><p className="val">{compact(impostosAno)}</p><p className="sub">{impostosAno + contasAno > 0 ? pct(impostosAno / (impostosAno + contasAno)) + ' do total pago' : '—'}</p></div>
        <div className="page-card tax-kpi" style={{ ['--k' as string]: '#1f618d' }}><p className="lbl">Contas a pagar pagas</p><p className="val">{compact(contasAno)}</p><p className="sub">Sem os impostos</p></div>
        <div className="page-card tax-kpi" style={{ ['--k' as string]: '#7d3c98' }}><p className="lbl">Mês mais pesado</p><p className="val">{heaviest.total > 0 ? MONTHS[heaviest.month - 1] : '—'}</p><p className="sub">{heaviest.total > 0 ? compact(heaviest.total) : 'Sem lançamentos'}</p></div>
        <div className="page-card tax-kpi" style={{ ['--k' as string]: '#16a085' }}><p className="lbl">Provisão mensal IRPJ/CSLL</p><p className="val">{provisao ? compact(provisao) : '—'}</p><p className="sub">Média do trimestre ÷ 3</p></div>
      </section>

      <section className="page-card tax-cal-compare">
        <h2>{year - 1} x {year} (valores pagos)</h2>
        <div className="tax-cmp-grid">
          {([['Impostos', impostosAnt, impostosAno], ['Contas a pagar', contasAnt, contasAno], ['Total', impostosAnt + contasAnt, impostosAno + contasAno]] as const).map(([label, anterior, atual]) => {
            const change = compare(atual, anterior)
            return <div key={label} className="tax-cmp">
              <p className="lbl">{label}</p>
              <div className="tax-cmp-row"><span className="y prev">{year - 1}<b>{compact(anterior)}</b></span><span className="arrow">→</span><span className="y cur">{year}<b>{compact(atual)}</b></span></div>
              <p className={'chg ' + (change == null ? '' : change > 0 ? 'up' : 'down')}>{change == null ? 'Sem dados do ano anterior' : (change > 0 ? '+' : '') + pct(change) + ' · ' + (atual - anterior >= 0 ? '+' : '') + compact(atual - anterior)}</p>
            </div>
          })}
        </div>
        <p className="tax-cal-note">O ano em andamento só tem os meses já pagos; a comparação fica justa ao fechar o ano.</p>
      </section>

      <section className="page-card">
        <h2>Calendário de {year}</h2>
        <div className="tax-cal-legend">
          {(filter !== 'conta') && TAX_GROUPS.filter(group => yearItems.some(item => item.grupo === group)).map(group => <span key={group}><i style={{ background: colorOf({ bloco: 'imposto', grupo: group }) }} />{group}</span>)}
          {(filter !== 'imposto') && ACCOUNT_GROUPS.filter(group => yearItems.some(item => item.bloco === 'conta' && item.grupo === group)).map(group => <span key={group}><i style={{ background: colorOf({ bloco: 'conta', grupo: group }) }} />{group}</span>)}
          <span><i className="previsto" />Previsto (ainda não pago)</span>
        </div>
        <div className="tax-cal-months">
          {byMonth.map(({ month, items, total }) => {
            const first = new Date(year, month - 1, 1).getDay()
            const last = new Date(year, month, 0).getDate()
            return <article className="tax-month" key={month} id={'mes-' + month}>
              <header><span className="name">{MONTHS[month - 1]} {year}</span><span className="tot">{total ? compact(total) : '—'}</span></header>
              <div className="tax-grid">
                {WEEK.map((day, index) => <span key={'w' + index} className="wd">{day}</span>)}
                {Array.from({ length: first }, (_, index) => <span key={'e' + index} />)}
                {Array.from({ length: last }, (_, index) => {
                  const day = index + 1
                  const dayItems = items.filter(item => item.day === day)
                  const weekend = [0, 6].includes(new Date(year, month - 1, day).getDay())
                  const colors = Array.from(new Set(dayItems.map(colorOf)))
                  const background = colors.length === 1 ? colors[0] : colors.length ? 'linear-gradient(135deg,' + colors.map((color, i) => `${color} ${i * 100 / colors.length}%,${color} ${(i + 1) * 100 / colors.length}%`).join(',') + ')' : undefined
                  return <span key={day} className={'d' + (weekend ? ' we' : '') + (dayItems.length ? ' ev' : '') + (dayItems.length && dayItems.every(item => item.etapa === 'previsto') ? ' prev' : '')} style={background ? { background } : undefined} title={dayItems.map(item => `${item.descricao} – ${money.format(item.value)} (${item.etapa})`).join('\n')}>{day}</span>
                })}
              </div>
              {items.length ? <ul className="tax-list">
                {items.map(item => <li key={item.id} className={item.etapa}>
                  <span className="dt" style={{ background: colorOf(item) }}>{String(item.day).padStart(2, '0')}/{String(month).padStart(2, '0')}</span>
                  <span className="ds"><b>{item.descricao}</b><small>{item.grupo}{item.etapa === 'previsto' ? ' · previsto' : ''}</small></span>
                  <span className="v">{compact(item.value)}</span>
                </li>)}
              </ul> : <p className="tax-empty">Nada lançado</p>}
            </article>
          })}
        </div>
      </section>

      <section className="tax-cal-two">
        <div className="page-card">
          <h2>Quanto sai por mês</h2>
          <div className="tax-bars" role="img" aria-label={'Total pago e previsto por mês em ' + year}>
            {byMonth.map(({ month, impostos, contas, total }) => <div key={month} className="tax-bar" title={`${MONTHS[month - 1]}: impostos ${money.format(impostos)} · contas ${money.format(contas)}`}>
              <div className="stack" style={{ height: (total / maxMonth * 100) + '%' }}>
                <i style={{ height: total ? (contas / total * 100) + '%' : 0, background: '#1f618d' }} />
                <i style={{ height: total ? (impostos / total * 100) + '%' : 0, background: '#c0392b' }} />
              </div>
              <span>{MONTHS[month - 1].slice(0, 3)}</span>
            </div>)}
          </div>
          <div className="tax-cal-legend"><span><i style={{ background: '#c0392b' }} />Impostos</span><span><i style={{ background: '#1f618d' }} />Contas a pagar</span></div>
        </div>
        <div className="page-card">
          <h2>Agrupamento</h2>
          <div className="tax-groups">
            {groups.length ? groups.map(group => <div key={group.bloco + group.grupo} className="tax-g">
              <span className="nm">{group.grupo} <small>{group.bloco === 'imposto' ? 'imposto' : 'conta a pagar'}</small></span>
              <span className="vl">{compact(group.total)} · {pct(group.total / groupsTotal)}</span>
              <div className="bar"><i style={{ width: (group.total / groupsTotal * 100) + '%', background: colorOf(group) }} /></div>
            </div>) : <p className="tax-empty">Nada lançado em {year}.</p>}
          </div>
        </div>
      </section>

      <section className="page-card">
        <h2>Consolidação de {year}</h2>
        <div className="tax-table-wrap">
          <table className="tax-table">
            <thead><tr><th>Grupo</th><th>Tipo</th><th className="n">Lançamentos</th><th className="n">Pago</th><th className="n">Previsto</th><th className="n">Total</th><th className="n">% do total</th></tr></thead>
            <tbody>{groups.map(group => <tr key={group.bloco + group.grupo}><td><i className="sw" style={{ background: colorOf(group) }} />{group.grupo}</td><td>{group.bloco === 'imposto' ? 'Imposto' : 'Conta a pagar'}</td><td className="n">{group.qtd}</td><td className="n">{money.format(group.pago)}</td><td className="n">{money.format(group.previsto)}</td><td className="n">{money.format(group.total)}</td><td className="n">{pct(group.total / groupsTotal)}</td></tr>)}</tbody>
            <tfoot><tr><td colSpan={3}>TOTAL</td><td className="n">{money.format(pagoTotal)}</td><td className="n">{money.format(previstoTotal)}</td><td className="n">{money.format(pagoTotal + previstoTotal)}</td><td className="n">100%</td></tr></tfoot>
          </table>
        </div>
        <p className="tax-cal-note">A separação entre imposto e conta a pagar segue a conta do Plano de Contas escolhida na despesa (e o nome da guia, quando a conta não diz). Uma guia lançada na conta errada cai no grupo errado.</p>
      </section>
    </section>
  )
}
