export type MembershipFieldType = 'text' | 'textarea' | 'number' | 'email' | 'phone' | 'date' | 'select' | 'checkbox';

export type MembershipField = {
  id: string;
  key: string;
  label: string;
  type: MembershipFieldType;
  options: string[];
  isRequired: boolean;
  showInTable: boolean;
  isActive: boolean;
  sortOrder: number;
};

export type Member = {
  id: string;
  data: Record<string, string | number | boolean>;
  status: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export const MEMBER_STATUS_LABELS: Record<string, string> = {
  active: 'Active',
  inactive: 'Inactive',
  transferred: 'Transferred',
  deceased: 'Deceased',
};

export const FIELD_TYPE_LABELS: Record<MembershipFieldType, string> = {
  text: 'Short text',
  textarea: 'Long text',
  number: 'Number',
  email: 'Email',
  phone: 'Phone number',
  date: 'Date',
  select: 'Dropdown (choose one)',
  checkbox: 'Yes / No',
};

export function memberName(member: Member, fields: MembershipField[]) {
  const nameField = fields.find((field) => field.key === 'full_name') || fields.find((field) => field.type === 'text');
  const value = nameField ? member.data[nameField.key] : '';
  return String(value || 'Unnamed member');
}

export function formatMemberValue(field: MembershipField, value: unknown) {
  if (value === undefined || value === null || value === '') return '';
  if (field.type === 'checkbox') return value === true ? 'Yes' : 'No';
  if (field.type === 'date') {
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  return String(value);
}

/** Reads a CSV export (or any spreadsheet saved as CSV) into rows keyed by column heading. */
export function parseCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^﻿/, '');
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  const [header, ...body] = rows;
  if (!header) return [];
  return body.map((values) => Object.fromEntries(header.map((name, index) => [name.trim(), (values[index] || '').trim()])));
}

export type SpreadsheetRow = { rowNumber: number; cells: Record<string, string> };

/** Column headings compared loosely: case, extra spaces and a trailing "*" are ignored. */
export const normalizeHeading = (value: string) => value.replace(/\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

const pad = (value: number) => String(value).padStart(2, '0');

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  // Excel stores dates without a time zone; read-excel-file returns them as UTC midnight.
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`;
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(10)));
  return String(value).trim();
}

/**
 * Reads an Excel (.xlsx) or CSV file into rows keyed by column heading. The first non-empty row is the
 * heading row; `rowNumber` is the row's number as shown in Excel, for error messages.
 */
export async function readSpreadsheetRows(file: File): Promise<SpreadsheetRow[]> {
  const name = file.name.toLowerCase();
  let grid: unknown[][];
  if (name.endsWith('.xlsx') || file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
    const { readSheet } = await import('read-excel-file/browser');
    grid = (await readSheet(file)) as unknown[][];
  } else if (name.endsWith('.xls')) {
    throw new Error('Old .xls files cannot be read. In Excel choose File > Save As > Excel Workbook (.xlsx), then import that file.');
  } else {
    const rows = parseCsv(await file.text());
    if (!rows.length) return [];
    const header = Object.keys(rows[0]);
    grid = [header, ...rows.map((row) => header.map((column) => row[column]))];
  }

  const headerIndex = grid.findIndex((row) => row.some((cell) => cellText(cell)));
  if (headerIndex === -1) return [];
  const header = grid[headerIndex].map((cell) => cellText(cell));
  const result: SpreadsheetRow[] = [];
  grid.slice(headerIndex + 1).forEach((row, offset) => {
    const cells: Record<string, string> = {};
    header.forEach((column, index) => {
      if (column) cells[column] = cellText(row[index]);
    });
    if (Object.values(cells).some(Boolean)) result.push({ rowNumber: headerIndex + offset + 2, cells });
  });
  return result;
}

export const MEMBER_GROUPS = ['Children', 'Youth', 'Men', 'Women'] as const;
