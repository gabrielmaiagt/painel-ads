import { readFile } from 'node:fs/promises';
const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const file = args.find(arg => arg !== '--dry-run');
const base = process.env.PAINEL_URL || 'http://127.0.0.1:3000';
if (!process.env.API_TOKEN) throw new Error('Configure API_TOKEN no ambiente ou no arquivo .env');
let input = '';
if (file && file !== '-') input = await readFile(file,'utf8');
else for await (const chunk of process.stdin) input += String(chunk);
const response = await fetch(new URL('/api/atualizar'+(dry ? '?dry-run=1' : ''),base),{
  method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.API_TOKEN},
  body:JSON.stringify(JSON.parse(input))
});
console.log(await response.text());
if (!response.ok) process.exitCode = 1;
