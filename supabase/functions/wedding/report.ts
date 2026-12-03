import { jsPDF } from 'npm:jspdf@4.2.1'

type ReportRow = { name: string; detail?: string; lines?: string[] }
const titles: Record<string, string> = {
  attendance: 'Lista de convidados confirmados',
  received: 'Relatório de presentes recebidos',
  pending: 'Pagamentos pendentes',
  complete: 'Relatório completo dos convidados',
}
export const money = (value: number) => new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'}).format(value / 100)
export const localDate = (value: string) => new Intl.DateTimeFormat('pt-BR', {timeZone:'America/Sao_Paulo',dateStyle:'short'}).format(new Date(value.includes('T') ? value : value + 'T12:00:00-03:00'))

export async function weddingReport(
  kind: string, rows: ReportRow[], summary: string, settings: Record<string,string>, check: boolean,
) {
  const pdf = new jsPDF({format:'a4', unit:'mm', compress:true})
  const { bride_name, groom_name, venue_name, wedding_date } = settings
  const names = groom_name + ' & ' + bride_name
  let y = 0
  let mark: Uint8Array | undefined
  try {
    mark = Uint8Array.from(atob(MONOGRAM), char => char.charCodeAt(0))
  } catch { /* The report remains readable if the brand file is unavailable. */ }
  function header() {
    pdf.setFillColor('#ECEDE8').rect(0, 0, 210, 52, 'F')
    if (mark) pdf.addImage(mark, 'PNG', 177, 12, 15 * 270 / 294, 15, 'official-mark')
    const title = kind==='attendance' ? titles[kind]+' — '+names : titles[kind]
    pdf.setTextColor('#24343B').setFont('times','normal').setFontSize(18)
      .text(title, 17, 19, {maxWidth:155})
    pdf.setFont('helvetica','normal').setFontSize(10)
      .text(names + ' | ' + localDate(wedding_date) + ' | ' + venue_name, 17, 34, {maxWidth:155})
      .text('Emitido em ' + localDate(new Date().toISOString()), 17, 42)
    y = 64
  }
  header()
  if (!rows.length) pdf.text('Nenhum registro para os filtros selecionados.', 17, y)
  for (const row of rows) {
    pdf.setFontSize(10)
    const label = pdf.splitTextToSize(row.name, 166)
    const details = [row.detail, ...(row.lines ?? [])].filter((line): line is string => !!line).flatMap(line => pdf.splitTextToSize(line, 163))
    if (y + 8 + label.length * 5 > 275) { pdf.addPage(); header() }
    if (check) pdf.setDrawColor('#7F92A0').rect(190, y-3, 3.5, 3.5)
    pdf.setTextColor('#24343B').setFont('helvetica','bold').text(label,17,y)
    y += label.length * 5
    pdf.setFont('helvetica','normal')
    for (const line of details) {
      if (y > 275) { pdf.addPage(); header() }
      pdf.text(line,19,y)
      y += 5
    }
    if (y > 274) { pdf.addPage(); header() }
    pdf.setDrawColor('#C2D5E4').line(17,y,193,y)
    y += 8
  }
  if (y + 9 > 276) { pdf.addPage(); header() }
  pdf.setFont('helvetica','bold').text(pdf.splitTextToSize(summary,174),17,y + 5)
  const count = pdf.getNumberOfPages()
  for (let page=1; page<=count; page++) {
    pdf.setPage(page).setFont('helvetica','normal').setFontSize(9).setTextColor('#485B65').text(page + ' / ' + count,193,288,{align:'right'})
  }
  return pdf.output('arraybuffer')
}

import { MONOGRAM } from './monogram.ts'
