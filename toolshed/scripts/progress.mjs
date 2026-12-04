// Minimal terminal progress bar: bar.tick(label) after each step, bar.done() at the end.
export function progress(total, title = '') {
  let n = 0; const tty = process.stdout.isTTY, width = 28;
  const draw = (label = '') => {
    const pct = total ? n / total : 1, fill = Math.round(pct * width);
    const line = `${title} [${'#'.repeat(fill)}${'-'.repeat(width - fill)}] ${String(Math.round(pct * 100)).padStart(3)}% ${n}/${total} ${label}`;
    if (tty) process.stdout.write('\r\x1b[2K' + line.slice(0, process.stdout.columns - 1 || 120));
    else if (n === total || n % Math.max(1, Math.ceil(total / 10)) === 0) console.log(line);
  };
  draw();
  return { tick(label) { n++; draw(label); }, done() { if (tty) process.stdout.write('\n'); } };
}
