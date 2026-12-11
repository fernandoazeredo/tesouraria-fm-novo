import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyExpense, calendarItems, availableYears, defaultYear, irpjMonthlyProvision } from '../src/lib/taxCalendar.ts'
import { effectiveView } from '../src/lib/permissionCatalog.ts'

const admin = 'fernandoazeredo64@gmail.com', director = 'flavio.marques@marquesemuller.adv.br'

test('Classifica impostos pela conta do Plano de Contas e pelo nome da guia', () => {
  assert.deepEqual(classifyExpense({ id: '1', expenseAccountCode: '4.01.02', fornecedor: 'DARF IRPJ / CSLL 2372' }), { bloco: 'imposto', grupo: 'IRPJ / CSLL' })
  assert.deepEqual(classifyExpense({ id: '2', expenseAccountCode: '4.01.02', fornecedor: 'DARF PIS/COFINS 8109' }), { bloco: 'imposto', grupo: 'PIS / COFINS' })
  assert.deepEqual(classifyExpense({ id: '3', expenseAccountCode: '4.01.02', fornecedor: 'DARF CBS 2027' }), { bloco: 'imposto', grupo: 'CBS / IBS' })
  assert.deepEqual(classifyExpense({ id: '4', expenseAccountCode: '4.03.05', fornecedor: 'Guia FGTS Digital' }), { bloco: 'imposto', grupo: 'FGTS' })
  assert.deepEqual(classifyExpense({ id: '5', expenseAccountCode: '4.03.07', fornecedor: 'DCTFWeb' }), { bloco: 'imposto', grupo: 'INSS / DCTFWeb' })
  assert.deepEqual(classifyExpense({ id: '6', expenseAccountCode: '4.05.23', fornecedor: 'DARF 1708' }), { bloco: 'imposto', grupo: 'IRRF / Retenções' })
  assert.deepEqual(classifyExpense({ id: '7', expenseAccountCode: '4.07.06', fornecedor: 'IPTU Sala 1102' }), { bloco: 'imposto', grupo: 'IPTU / Taxas' })
  assert.deepEqual(classifyExpense({ id: '8', planoConta: { code: '5.03.02' }, fornecedor: 'Receita Federal' }), { bloco: 'imposto', grupo: 'Parcelamento' })
  assert.deepEqual(classifyExpense({ id: '9', expenseAccountCode: '4.01.03', fornecedor: 'DARM Prefeitura' }), { bloco: 'imposto', grupo: 'ISS' })
})

test('Contas a pagar ficam no grupo do Plano de Contas', () => {
  assert.deepEqual(classifyExpense({ id: 'a', expenseAccountCode: '4.07.04', fornecedor: 'Condomínio Sala 1002' }), { bloco: 'conta', grupo: 'Imóvel' })
  assert.deepEqual(classifyExpense({ id: 'b', expenseAccountCode: '4.04.09', fornecedor: 'Sul América' }), { bloco: 'conta', grupo: 'Colaboradores' })
  assert.deepEqual(classifyExpense({ id: 'c', expenseAccountCode: '4.02.03.21', fornecedor: 'Participação em processos' }), { bloco: 'conta', grupo: 'Comissões e participações' })
  assert.deepEqual(classifyExpense({ id: 'd', fornecedor: 'Fornecedor sem conta' }), { bloco: 'conta', grupo: 'Outras contas' })
})

test('Só impostos: contas a pagar ficam fora (estão no Calendário Financeiro)', () => {
  const items = calendarItems([
    { id: 'i', status: 'pago', paymentDate: '2027-03-20', valorTotal: 500, expenseAccountCode: '4.03.05', fornecedor: 'FGTS' },
    { id: 'c', status: 'pago', paymentDate: '2027-03-05', valorTotal: 3000, expenseAccountCode: '4.07.04', fornecedor: 'Condomínio' },
  ])
  assert.deepEqual(items.map(item => item.id), ['i'])
})

test('Começa em 2027: lançamentos de 2026 ficam fora e as abas de ano são criadas sozinhas', () => {
  const items = calendarItems([
    { id: 'old', status: 'pago', paymentDate: '2026-07-30', valorTotal: 1000, expenseAccountCode: '4.01.02', fornecedor: 'DARF IRPJ' },
    { id: 'fut', status: 'agendado', paymentDate: '2029-01-30', valorTotal: 1000, expenseAccountCode: '4.01.02', fornecedor: 'DARF IRPJ' },
  ])
  assert.deepEqual(items.map(item => item.id), ['fut'])
  assert.deepEqual(availableYears([], 2026), [2027])
  assert.deepEqual(availableYears([], 2028), [2027, 2028])
  assert.deepEqual(availableYears(items, 2027), [2027, 2028, 2029])
  assert.equal(defaultYear(2026), 2027)
  assert.equal(defaultYear(2028), 2028)
})

test('Pago entra com data real; aprovado/agendado vira previsto; rascunho fica fora', () => {
  const items = calendarItems([
    { id: 'p', status: 'pago', paymentDate: '2027-01-29', valorTotal: 150000, expenseAccountCode: '4.01.02', fornecedor: 'DARF IRPJ/CSLL' },
    { id: 'q', status: 'agendado', paymentDate: '2027-02-20', valorTotal: 20000, expenseAccountCode: '4.03.07', fornecedor: 'DCTFWeb' },
    { id: 'r', status: 'rascunho', paymentDate: '2027-02-25', valorTotal: 999, expenseAccountCode: '4.07.04' },
    { id: 's', status: 'pago', valorTotal: 10 },
  ])
  assert.deepEqual(items.map(item => [item.id, item.etapa, item.year, item.month, item.day]), [['p', 'pago', 2027, 1, 29], ['q', 'previsto', 2027, 2, 20]])
  assert.deepEqual(availableYears(items, 2026), [2027])
})

test('Provisão de IRPJ/CSLL usa a média das guias trimestrais ÷ 3', () => {
  const items = calendarItems([
    { id: '1', status: 'pago', paymentDate: '2027-07-30', valorTotal: 147578.99, expenseAccountCode: '4.01.02', fornecedor: 'DARF IRPJ CSLL 1º tri' },
    { id: '2', status: 'pago', paymentDate: '2027-07-30', valorTotal: 209591.12, expenseAccountCode: '4.01.02', fornecedor: 'DARF IRPJ CSLL 2º tri' },
  ])
  assert.equal(irpjMonthlyProvision(items, 2027), 59528.35)
})

test('Menu exclusivo: padrão Fernando e Flávio; Fernando pode liberar para qualquer perfil', () => {
  assert.equal(effectiveView('calendario_tributario', 'diretor', director, null, admin, director), true)
  assert.equal(effectiveView('calendario_tributario', 'tesouraria', 'socorro@marquesemuller.adv.br', null, admin, director), false)
  assert.equal(effectiveView('calendario_tributario', 'tesouraria', 'socorro@marquesemuller.adv.br', { schemaVersion: 1, modules: { calendario_tributario: { ver: true } } }, admin, director), true)
})

test('Tela de permissões segue a ordem do menu lateral', async () => {
  const { modulePaths } = await import('../src/lib/permissionCatalog.ts')
  const fs = await import('node:fs')
  const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const menuOrder = [...app.matchAll(/\{ to: '([^']+)', label:/g)].map(m => m[1])
  const permOrder = Object.values(modulePaths)
  assert.deepEqual(permOrder, menuOrder.filter(path => permOrder.includes(path)))
})
