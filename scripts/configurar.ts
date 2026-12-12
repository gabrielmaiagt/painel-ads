import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const secret = () => randomBytes(18).toString('base64url');
try {
  writeFileSync('.env', `PAINEL_SENHA=${secret()}\nSESSION_SECRET=${secret()}\nAPI_TOKEN=${secret()}\nKIRVANO_TOKEN=${secret()}\n`, { flag: 'wx', mode: 0o600 });
  console.log('Configuração criada. A senha está na linha PAINEL_SENHA do arquivo .env.');
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  console.log('Use a senha da linha PAINEL_SENHA no arquivo .env existente.');
}
