import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export type ExportFormat = 'excel' | 'pdf' | 'csv';

export interface ExportDataPayload {
  filename: string;
  title: string;
  headers: string[];
  rows: (string | number)[][];
  pharmacyName?: string;
}

export function exportToCSV(payload: ExportDataPayload): void {
  const { filename, headers, rows } = payload;
  const csvContent =
    'data:text/csv;charset=utf-8,\uFEFF' +
    [
      headers.map(h => `"${String(h).replace(/"/g, '""')}"`).join(','),
      ...rows.map(row => row.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\r\n');

  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function exportToExcel(payload: ExportDataPayload): void {
  const { filename, title, headers, rows } = payload;
  const worksheetData = [headers, ...rows];
  const worksheet = XLSX.utils.aoa_to_sheet(worksheetData);

  // Auto-fit column widths
  const colWidths = headers.map((header, colIndex) => {
    let maxLength = String(header).length;
    for (const row of rows) {
      const cellValue = row[colIndex];
      if (cellValue !== undefined && cellValue !== null) {
        maxLength = Math.max(maxLength, String(cellValue).length);
      }
    }
    return { wch: Math.min(Math.max(maxLength + 3, 10), 45) };
  });
  worksheet['!cols'] = colWidths;

  const workbook = XLSX.utils.book_new();
  const safeSheetName = (title || 'Report').substring(0, 31).replace(/[\\/?*[\]]/g, '');
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName);

  const cleanFilename = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(workbook, cleanFilename);
}

export function exportToPDF(payload: ExportDataPayload): void {
  const { filename, title, headers, rows, pharmacyName = 'PharmaFlow Pharmacy' } = payload;
  const isLandscape = headers.length > 5;
  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Top header banner
  doc.setFillColor(13, 148, 136); // Teal #0D9488
  doc.rect(0, 0, pageWidth, 55, 'F');

  // Header Title
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(pharmacyName, 24, 28);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Official Pharmacy Management Report · ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`, 24, 44);

  // Document Title
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 24, 82);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(`Total Records: ${rows.length} | Exported by Pharmacist Portal`, 24, 96);

  // Draw dividing line
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(1);
  doc.line(24, 104, pageWidth - 24, 104);

  // Table
  autoTable(doc, {
    startY: 114,
    head: [headers],
    body: rows.map(r => r.map(c => String(c ?? ''))),
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42], // Slate #0F172A
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
      halign: 'left',
      cellPadding: 6,
    },
    bodyStyles: {
      textColor: [51, 65, 85],
      fontSize: 8,
      cellPadding: 5.5,
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    styles: {
      overflow: 'linebreak',
      cellWidth: 'auto',
    },
    margin: { top: 114, left: 24, right: 24, bottom: 40 },
    didDrawPage: data => {
      // Footer page numbering
      const str = `Page ${data.pageNumber}`;
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(str, pageWidth - 60, pageHeight - 16);
      doc.text('Confidential - PharmaFlow Internal Record', 24, pageHeight - 16);
    },
  });

  const cleanFilename = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  doc.save(cleanFilename);
}

export function executeExport(format: ExportFormat, payload: ExportDataPayload): void {
  if (format === 'excel') {
    exportToExcel(payload);
  } else if (format === 'pdf') {
    exportToPDF(payload);
  } else {
    exportToCSV(payload);
  }
}

