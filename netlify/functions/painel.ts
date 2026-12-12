import { hostedDb } from '../../src/db.ts';
import { handle } from '../../src/handler.ts';

export default (request: Request, context: { ip: string }) => handle(request,hostedDb,context.ip);
export const config = { path:['/','/entrar','/sair','/anuncios','/reprovados','/expert/:id','/levas','/contas','/anuncio/:id','/vendas','/api/:action','/webhook/:gateway','/webhook/:gateway/:negocio'] };
