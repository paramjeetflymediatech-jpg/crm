const zlib = require('zlib');

// ─────────────────────────────────────────────────────────────────────────────
// CRC32 + Minimal ZIP Writer & Reader (Zero External Dependencies)
// ─────────────────────────────────────────────────────────────────────────────

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  const now = new Date();
  const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
  const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const compressed = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    // Local file header (30 bytes + filename)
    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0); // signature
    localHdr.writeUInt16LE(20, 4);         // version needed
    localHdr.writeUInt16LE(0x0800, 6);     // UTF-8 flag
    localHdr.writeUInt16LE(8, 8);          // compression: deflate
    localHdr.writeUInt16LE(dosTime, 10);
    localHdr.writeUInt16LE(dosDate, 12);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(compressed.length, 18);
    localHdr.writeUInt32LE(rawBuf.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, compressed);

    // Central directory header (46 bytes + filename)
    const cdHdr = Buffer.alloc(46);
    cdHdr.writeUInt32LE(0x02014b50, 0);
    cdHdr.writeUInt16LE(20, 4);
    cdHdr.writeUInt16LE(20, 6);
    cdHdr.writeUInt16LE(0x0800, 8);
    cdHdr.writeUInt16LE(8, 10);
    cdHdr.writeUInt16LE(dosTime, 12);
    cdHdr.writeUInt16LE(dosDate, 14);
    cdHdr.writeUInt32LE(crc, 16);
    cdHdr.writeUInt32LE(compressed.length, 20);
    cdHdr.writeUInt32LE(rawBuf.length, 24);
    cdHdr.writeUInt16LE(nameBuf.length, 28);
    cdHdr.writeUInt16LE(0, 30);
    cdHdr.writeUInt16LE(0, 32);
    cdHdr.writeUInt16LE(0, 34);
    cdHdr.writeUInt16LE(0, 36);
    cdHdr.writeUInt32LE(0, 38);
    cdHdr.writeUInt32LE(offset, 42);

    centralParts.push(cdHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function readZipEntries(buffer) {
  // Locate End of Central Directory (EOCD)
  let eocdOffset = -1;
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid XLSX file: ZIP End of Central Directory not found.');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  const files = new Map();

  let ptr = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (buffer.readUInt32LE(ptr) !== 0x02014b50) {
      throw new Error('Invalid XLSX file: corrupt ZIP central directory.');
    }
    const method = buffer.readUInt16LE(ptr + 10);
    const compSize = buffer.readUInt32LE(ptr + 20);
    const nameLen = buffer.readUInt16LE(ptr + 28);
    const extraLen = buffer.readUInt16LE(ptr + 30);
    const commentLen = buffer.readUInt16LE(ptr + 32);
    const localOffset = buffer.readUInt32LE(ptr + 42);
    const fileName = buffer.slice(ptr + 46, ptr + 46 + nameLen).toString('utf8');

    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compData = buffer.slice(dataStart, dataStart + compSize);

    let rawData;
    if (method === 0) {
      rawData = compData;
    } else if (method === 8) {
      rawData = zlib.inflateRawSync(compData);
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) in XLSX.`);
    }

    files.set(fileName, rawData);
    ptr += 46 + nameLen + extraLen + commentLen;
  }

  return files;
}

// ─────────────────────────────────────────────────────────────────────────────
// OpenXML (.xlsx) Workbook Builder
// ─────────────────────────────────────────────────────────────────────────────

function xmlEscape(val) {
  return String(val ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colIndexToLetter(colIdx) {
  let letter = '';
  let n = colIdx + 1;
  while (n > 0) {
    const mod = (n - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

function sanitizeSheetName(name, usedNames) {
  let clean = String(name || 'Sheet')
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim()
    .slice(0, 31) || 'Sheet';
  let candidate = clean;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter++})`;
    candidate = clean.slice(0, 31 - suffix.length) + suffix;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function buildCellXml(cellRef, value, { isHeader = false, isTotal = false } = {}) {
  if (isHeader) {
    return `<c r="${cellRef}" s="1" t="inlineStr"><is><t>${xmlEscape(value)}</t></is></c>`;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const style = isTotal ? 4 : 3;
    return `<c r="${cellRef}" s="${style}"><v>${value}</v></c>`;
  }
  const str = value === null || value === undefined ? '' : String(value);
  const style = isTotal ? 2 : 0;
  return `<c r="${cellRef}" s="${style}" t="inlineStr"><is><t>${xmlEscape(str)}</t></is></c>`;
}

function buildWorksheetXml(sheet) {
  const headers = sheet.headers || [];
  const rows = sheet.rows || [];
  const totalRow = sheet.totalRow || null;
  const colWidths = sheet.colWidths || headers.map((h, idx) => {
    let maxLen = String(h || '').length + 4;
    for (const r of rows.slice(0, 100)) {
      const len = String(r[idx] ?? '').length + 3;
      if (len > maxLen) maxLen = len;
    }
    return Math.min(48, Math.max(12, maxLen));
  });

  const colsXml = colWidths.map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`).join('');

  const xmlRows = [];
  // Row 1: Header
  if (headers.length > 0) {
    const headerCells = headers.map((h, cIdx) => buildCellXml(`${colIndexToLetter(cIdx)}1`, h, { isHeader: true })).join('');
    xmlRows.push(`<row r="1" ht="24" customHeight="1">${headerCells}</row>`);
  }

  const startDataRow = headers.length > 0 ? 2 : 1;
  rows.forEach((row, rIdx) => {
    const rowNum = startDataRow + rIdx;
    const cellsXml = row.map((val, cIdx) => buildCellXml(`${colIndexToLetter(cIdx)}${rowNum}`, val)).join('');
    xmlRows.push(`<row r="${rowNum}">${cellsXml}</row>`);
  });

  if (totalRow && totalRow.length > 0) {
    const totalRowNum = startDataRow + rows.length;
    const cellsXml = totalRow.map((val, cIdx) => buildCellXml(`${colIndexToLetter(cIdx)}${totalRowNum}`, val, { isTotal: true })).join('');
    xmlRows.push(`<row r="${totalRowNum}" ht="22" customHeight="1">${cellsXml}</row>`);
  }

  const lastCol = colIndexToLetter(Math.max(0, headers.length - 1));
  const lastRow = Math.max(1, startDataRow + rows.length - (totalRow ? 0 : 1));
  const autoFilterXml = headers.length > 0 && rows.length > 0
    ? `<autoFilter ref="A1:${lastCol}${startDataRow + rows.length - 1}"/>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0">
      ${headers.length > 0 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="18"/>
  <cols>${colsXml}</cols>
  <sheetData>${xmlRows.join('')}</sheetData>
  ${autoFilterXml}
  <dimension ref="A1:${lastCol}${lastRow}"/>
</worksheet>`;
}

function buildStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0"/>
  </numFmts>
  <fonts count="3">
    <font><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE0E7FF"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
    </border>
    <border>
      <top style="thin"><color rgb="FF6366F1"/></top>
      <bottom style="double"><color rgb="FF6366F1"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="5">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="2" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="164" fontId="2" fillId="3" borderId="2" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
  </cellXfs>
</styleSheet>`;
}

/**
 * Generates an .xlsx binary Buffer from an array of sheet definitions:
 * [{ name: 'Monthly Report', headers: [...], rows: [[...]], totalRow: [...] }]
 */
function buildXlsxBuffer(sheets) {
  const usedNames = new Set();
  const normalizedSheets = (sheets || []).map((s, idx) => ({
    ...s,
    safeName: sanitizeSheetName(s.name || `Sheet ${idx + 1}`, usedNames)
  }));

  const entries = [
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${normalizedSheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n  ')}
</Types>`
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    },
    {
      name: 'xl/workbook.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${normalizedSheets.map((s, i) => `<sheet name="${xmlEscape(s.safeName)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n    ')}
  </sheets>
</workbook>`
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${normalizedSheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n  ')}
  <Relationship Id="rId${normalizedSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
    },
    {
      name: 'xl/styles.xml',
      data: buildStylesXml()
    }
  ];

  normalizedSheets.forEach((sheet, i) => {
    entries.push({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: buildWorksheetXml(sheet)
    });
  });

  return createZipBuffer(entries);
}

// ─────────────────────────────────────────────────────────────────────────────
// OpenXML (.xlsx) Reader & Importer (supports Grover 2 (2).xlsx + standard)
// ─────────────────────────────────────────────────────────────────────────────

function xmlUnescape(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function colLetterToIndex(letters) {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function excelSerialToDate(serial) {
  const n = Number(serial);
  if (!Number.isFinite(n) || n < 20000 || n > 80000) return null;
  const ms = Date.UTC(1899, 11, 30) + Math.round(n) * 86400000;
  return new Date(ms);
}

function parseXlsxSheets(buffer) {
  const files = readZipEntries(buffer);

  const wbXml = files.get('xl/workbook.xml')?.toString('utf8');
  if (!wbXml) throw new Error('Invalid XLSX: xl/workbook.xml missing.');

  const relsXml = files.get('xl/_rels/workbook.xml.rels')?.toString('utf8') || '';
  const relMap = new Map();
  for (const m of relsXml.matchAll(/<Relationship\s+[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    relMap.set(m[1], m[2].startsWith('/') ? m[2].slice(1) : `xl/${m[2]}`);
  }

  let sharedStrings = [];
  const ssXml = files.get('xl/sharedStrings.xml')?.toString('utf8');
  if (ssXml) {
    const sis = ssXml.match(/<si>[\s\S]*?<\/si>/g) || [];
    sharedStrings = sis.map(si =>
      (si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || [])
        .map(t => xmlUnescape(t.replace(/<[^>]+>/g, '')))
        .join('')
    );
  }

  const sheets = [];
  for (const m of wbXml.matchAll(/<sheet\s+[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)) {
    const name = xmlUnescape(m[1]);
    const rId = m[2];
    const targetPath = relMap.get(rId);
    const sheetXml = targetPath ? files.get(targetPath)?.toString('utf8') : null;
    if (!sheetXml) continue;

    const rows = [];
    const rowMatches = sheetXml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || [];
    for (const rowXml of rowMatches) {
      const cells = rowXml.match(/<c\b[^>]*>[\s\S]*?<\/c>/g) || [];
      const rowArr = [];
      for (const c of cells) {
        const refMatch = c.match(/r="([A-Z]+)[0-9]+"/);
        if (!refMatch) continue;
        const colIdx = colLetterToIndex(refMatch[1]);
        const t = (c.match(/t="([^"]+)"/) || [])[1];
        const vMatch = c.match(/<v>([\s\S]*?)<\/v>/);
        const isMatch = c.match(/<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>[\s\S]*?<\/is>/);

        let val = null;
        if (t === 'inlineStr' && isMatch) {
          val = xmlUnescape(isMatch[1]);
        } else if (vMatch) {
          const rawVal = xmlUnescape(vMatch[1]);
          if (t === 's') {
            val = sharedStrings[Number(rawVal)] ?? '';
          } else if (t === 'b') {
            val = rawVal === '1';
          } else if (t === 'str' || t === 'e') {
            val = rawVal;
          } else {
            const num = Number(rawVal);
            val = Number.isNaN(num) ? rawVal : num;
          }
        }
        rowArr[colIdx] = val;
      }
      rows.push(rowArr);
    }

    sheets.push({ name, rows });
  }

  return sheets;
}

module.exports = {
  buildXlsxBuffer,
  parseXlsxSheets,
  excelSerialToDate
};
