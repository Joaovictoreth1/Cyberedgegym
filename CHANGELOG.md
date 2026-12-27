# Histórico de mudanças

## Em desenvolvimento

- O formulário identifica nome, organização e telefone para o preenchimento
  automático do navegador.
- A verificação isolada do frontend está documentada no README. A suíte
  Chromium cobre o aviso de retentativa de um segundo.

## 1.1.0 — estado inicial documentado

- A página de apresentação é compilada para `dist/`. O formulário consulta a
  origem da API configurada no build e confirma o envio apenas após HTTP 201.
- Em caso de erro de rede ou HTTP 409, uma retentativa sem alterações
  reutiliza a chave de idempotência. Alterar os dados gera outra chave.
