export function downloadCsv(filename: string, header: readonly string[], rows: readonly (readonly number[])[]) {
  const quote = (value: string) => '"' + value.replaceAll('"', '""') + '"';
  const file = new Blob([header.map(quote).join(',') + '\n' + rows.map(row => row.join(',')).join('\n') + '\n'],
    { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
