# brain-frontend — instruções para Codex

Leia `../AGENTS.md`, `../AI_WORKFLOW.md`, `../PRODUCTS.md` e `CLAUDE.md` como documentação operacional compartilhada. Preserve alterações existentes e isolamento de tenant.

## Plano preparado

- [Equipe, conta multi-clínica e clínica própria](../z_prompts/ROTEIRO_EQUIPE_CONTA_MULTI_CLINICA.md) — prompt 4: criar clínica com conta existente, incluindo médico com portais revogados e CTA dos planos. Depende do contrato 1 e login/seletor 3. PLANEJADO, NÃO EXECUTADO, sem autorização de publicação.

  Revisão pós-TASK-056: conservar /esqueci_senha → /codigo → /atualizar_senha, token apenas em memória e limpeza ao sair do passo de senha. Prompt 4 por último, após consolidação de 2/3; recuperação pessoal não reativa portal revogado.
