# brain-frontend

Site, cadastro, compra e admin da Brain. As telas clínicas ficam no Brain-Message-Frontend. Next.js com export estático.

## Comandos
- Instalar: `npm ci`
- Testes: `npm test`
- Tipos: `.\node_modules\.bin\tsc.cmd --noEmit`
- Build: `npm run build` (no Windows, abra a pasta com o mesmo uso de maiúsculas do caminho real)
- Não rode `npm run lint`: o ESLint não está instalado.

## Armadilhas
- Export estático: sem SSR, middleware ou rota de API.
- `NEXT_PUBLIC_*` entra só no build, pelos `ARG` do Dockerfile. Trocar no painel exige rebuild.
- `/api/` é proxy do brain-api no `nginx.conf`; o cookie `__Host-` depende da mesma origem.
- `?next=` passa por `lib/safe-next.ts`.

## Decisões
- O portão de lançamento é constante de código (`app/(site)/_lib/launch.ts`), não variável de ambiente.
- WhatsApp da secretarIA está escondido por `lib/whatsapp-flag.ts`, não apagado. Os textos não o prometem.
- Sem período de teste no funil.

`docs/` é a fonte; atualize depois de validar.

Texto anterior deste arquivo: `_arquivo/2026-12-22/CLAUDE-antigo.md` (histórico; não seguir).
