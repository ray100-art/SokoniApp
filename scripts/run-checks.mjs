// Runs every offline check in scripts/ one after another and stops at the first failure.
// None of them touch the real Supabase project or Safaricom.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const checks = readdirSync('scripts')
  .filter((f) => /^check-.*\.(cjs|mjs)$/.test(f))
  .sort();

for (const file of checks) {
  console.log(`\n▶ ${file}`);
  execFileSync(process.execPath, [`scripts/${file}`], { stdio: 'inherit' });
}
console.log(`\nAll ${checks.length} checks passed.`);
