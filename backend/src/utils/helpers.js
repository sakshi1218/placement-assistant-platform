const XLSX = require('xlsx');
const { canAccessCollege } = require('../middleware/auth');

// Async route wrapper to avoid repeating try/catch in every endpoint
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch((err) => {
  console.error(req.method, req.originalUrl, err.message);
  const code = err.status || (err.code === 'P2002' ? 400 : 500);
  res.status(code).json({ error: err.message || 'Server error.' });
});

// Send JSON rows as .xlsx or .csv download
function sendSheet(res, rows, filename, format = 'xlsx') {
  const safeRows = rows.length ? rows : [{ Message: 'No records found' }];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(safeRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Data');

  if (String(format).toLowerCase() === 'csv') {
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
    res.setHeader('Content-Type', 'text/csv');
    return res.send(XLSX.utils.sheet_to_csv(ws));
  }
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  return res.send(buf);
}

// Fetch record and check college access in one line
async function findScoped(delegate, id, user, res, include) {
  const item = await delegate.findUnique({ where: { id }, ...(include ? { include } : {}) });
  if (!item) {
    res.status(404).json({ error: 'Record not found.' });
    return null;
  }
  if (item.collegeId && !canAccessCollege(user, item.collegeId)) {
    res.status(403).json({ error: 'Access denied for record outside your college.' });
    return null;
  }
  return item;
}

module.exports = { wrap, sendSheet, findScoped };
