import { buildXlsx, XLSX_MIME_TYPE } from '@/lib/xlsx-writer';

export type ExportColumn = {
  key: string;
  label: string;
};

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Downloads a real Excel workbook (.xlsx). Callers may still pass a ".xls" name from before; it is
 * saved as ".xlsx" so Excel opens it without a format warning.
 */
export function downloadRegistrationsExcel(input: {
  fileName: string;
  sheetName?: string;
  columns: ExportColumn[];
  rows: Array<Record<string, string>>;
}) {
  const bytes = buildXlsx({
    sheetName: input.sheetName || 'Registrations',
    headers: input.columns.map((column) => column.label),
    rows: input.rows.map((row) => input.columns.map((column) => String(row[column.key] ?? ''))),
  });
  const fileName = /\.xlsx?$/i.test(input.fileName) ? input.fileName.replace(/\.xlsx?$/i, '.xlsx') : `${input.fileName}.xlsx`;
  downloadBlob(new Blob([bytes as BlobPart], { type: XLSX_MIME_TYPE }), fileName);
}

export async function downloadRegistrationsPdf(input: {
  title: string;
  fileName: string;
  columns: ExportColumn[];
  rows: Array<Record<string, string>>;
}) {
  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: input.columns.length > 4 ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const usable = pageWidth - margin * 2;
  const columnWidth = usable / Math.max(input.columns.length, 1);
  const lineHeight = 4;
  let y = margin;

  const paintHeader = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(20);
    doc.text(input.title, margin, y + 4);
    y += 8;
    doc.setFontSize(8);
    const headerLines = input.columns.map((column) => doc.splitTextToSize(column.label, columnWidth - 2));
    const headerHeight = Math.max(...headerLines.map((lines) => lines.length), 1) * lineHeight + 3;
    doc.setFillColor(243, 244, 246);
    doc.rect(margin, y, usable, headerHeight, 'F');
    headerLines.forEach((lines, index) => {
      doc.text(lines, margin + index * columnWidth + 1, y + 3.4);
    });
    y += headerHeight;
    doc.setFont('helvetica', 'normal');
  };

  paintHeader();

  input.rows.forEach((row) => {
    const cells = input.columns.map((column) => doc.splitTextToSize(row[column.key] || '—', columnWidth - 2));
    const rowHeight = Math.max(...cells.map((lines) => lines.length), 1) * lineHeight + 2.4;
    if (y + rowHeight > pageHeight - margin) {
      doc.addPage();
      y = margin;
      paintHeader();
    }
    doc.setDrawColor(226);
    doc.line(margin, y + rowHeight, margin + usable, y + rowHeight);
    cells.forEach((lines, index) => {
      doc.text(lines, margin + index * columnWidth + 1, y + 3.4);
    });
    y += rowHeight;
  });

  doc.save(input.fileName);
}
