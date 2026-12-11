// Checks a lines file for the rotating AI disclosure: every line must say "AI" outright and be
// short. Run: node tools/check-ai-lines.mjs [path/to/ai-lines.json]
import {readFileSync} from 'node:fs';
const path = process.argv[2] || 'data/ai-lines.json';
const data = JSON.parse(readFileSync(path, 'utf8'));
let problems = 0;
for (const [set, lines] of Object.entries(data.sets || {})) {
  if (!Array.isArray(lines) || !lines.length) { console.log(`${set}: no lines`); problems++; continue; }
  for (const line of lines) {
    if (typeof line !== 'string' || !/\bAI\b/.test(line)) { console.log(`${set}: doesn't say "AI": ${line}`); problems++; }
    else if (line.trim().length > 220) { console.log(`${set}: too long (${line.length}): ${line}`); problems++; }
  }
  console.log(`${set}: ${lines.length} lines`);
}
if (problems) { console.log(`${problems} problem(s)`); process.exit(1); }
console.log('All lines disclose AI.');
